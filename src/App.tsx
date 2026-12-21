import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Story, 
  AviLevel, 
  StudentResult, 
  AccessibilitySettings, 
  TeacherSettings 
} from './types';
import { DEFAULT_STORIES } from './data/defaultStories';
import { Navbar } from './components/Navbar';
import { StoryCard } from './components/StoryCard';
import { isZichtbaar } from './utils/codes';
import { ReadingView } from './components/ReadingView';
import { QuizView } from './components/QuizView';
import { ReportModal } from './components/ReportModal';
import { TeacherStudio } from './components/TeacherStudio';
import { ReadingBuddy } from './components/ReadingBuddy';
import type { StudentProfile } from './components/WelcomeScreen';
import { melkStart, MelkModus, melkAanmelding, melkLeerkrachtSlot, apiFetch, bewaarResultaat, melkStuurResultaat, verwerkResultaatWachtrij, isTempoBetrouwbaar } from './utils/melk';
import { getAvailableDutchVoices, SpeechVoiceOption } from './utils/speech';
import { AVI_COLORS } from './utils/aviCalculator';
import { 
  Search, 
  Sparkles, 
  BookOpen, 
  Filter, 
  HelpCircle, 
  Award, 
  Plus, 
  Layers,
  Heart,
  TrendingUp,
  Volume2
} from 'lucide-react';

const AVI_LEVEL_LIST: AviLevel[] = [
  'AVI Start',
  'M3',
  'E3',
  'M4',
  'E4',
  'M5',
  'E5',
  'M6',
  'E6',
  'M7',
  'E7',
  'Plus'
];

export default function App() {
  // Stories state with local persistence
  const [stories, setStories] = useState<Story[]>(() => {
    const saved = localStorage.getItem('niveaulezer_stories');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return DEFAULT_STORIES;
  });

  // Results state: komen van de server (een leerling krijgt enkel zijn eigen resultaten, een beheerder alle).
  // Bewust NIET in localStorage: op een gedeeld toestel zou de volgende leerling anders resultaten van de vorige zien.
  const [results, setResults] = useState<StudentResult[]>([]);

  // Teacher settings
  const [teacherSettings, setTeacherSettings] = useState<TeacherSettings>(() => {
    const saved = localStorage.getItem('niveaulezer_teacher_settings');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return {
      teacherName: 'Meester Frank',
      teacherEmail: 'meesterfrank.kbk@gmail.com',
      schoolName: 'Basisschool',
      className: '4de leerjaar'
    };
  });

  // Hoe de app opstart: via MELK (leerling of leerkracht). Een leerling meldt aan op MELK-start; de naam komt uit het MELK-hart.
  const [modus] = useState<MelkModus>(() => melkStart());
  const [teacherReady, setTeacherReady] = useState(false);   // beheerder is nagekeken bij MELK
  const studentProfile: StudentProfile | null = useMemo(() => {
    if (modus === 'leerling') {
      const a = melkAanmelding();
      return a ? { voornaam: String(a.naam || ''), naam: '', klas: String(a.klasnaam || a.klas || ''), klasnummer: String(a.nr || ''), avatar: '', teachers: [] } : null;
    }
    if (modus === 'leerkracht') return { voornaam: 'Meester', naam: '', klas: '', klasnummer: '', avatar: '', teachers: [] };
    return null;
  }, [modus]);
  const studentName = studentProfile?.voornaam || '';

  // Accessibility Settings
  const [accessibilitySettings, setAccessibilitySettings] = useState<AccessibilitySettings>({
    fontFamily: 'lexend',
    fontSize: 'md',
    lineSpacing: 'relaxed',
    readingRuler: false,
    rulerColor: 'yellow',
    rulerHeight: 48,
    highlightSyllables: false,
    audioSpeed: 1.0,
    selectedVoiceURI: '',
    highContrast: false,
    bgColor: 'cream'
  });

  // Navigation / View state
  const [currentView, setCurrentView] = useState<'overview' | 'reading' | 'quiz'>('overview');
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [activeReportResult, setActiveReportResult] = useState<StudentResult | null>(null);
  const [isTeacherStudioOpen, setIsTeacherStudioOpen] = useState(false);

  // Filter states
  const [selectedLevelFilter, setSelectedLevelFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Active reading metrics tracking
  const [readingSession, setReadingSession] = useState<{
    durationSeconds: number;
    wordsRead: number;
    audioUrl?: string;
  }>({ durationSeconds: 0, wordsRead: 0 });

  // Voices
  const [voices, setVoices] = useState<SpeechVoiceOption[]>([]);

  // Initialize Web Speech voices on mount
  useEffect(() => {
    const loadVoices = () => {
      const dutchVoices = getAvailableDutchVoices();
      setVoices(dutchVoices);
      if (dutchVoices.length > 0 && !accessibilitySettings.selectedVoiceURI) {
        setAccessibilitySettings(prev => ({
          ...prev,
          selectedVoiceURI: dutchVoices[0].voice.voiceURI
        }));
      }
    };

    loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }, []);

  // De bibliotheek laden vanaf de server (de bron van de waarheid). Pas wanneer MELK gecontroleerd heeft wie je bent.
  const hasLoadedFromServerRef = useRef(false);
  const [isSyncingLibrary, setIsSyncingLibrary] = useState(true);
  const [librarySyncError, setLibrarySyncError] = useState<string | null>(null);
  const [isTestomgeving, setIsTestomgeving] = useState(false);

  useEffect(() => {
    if (modus === 'leerkracht') {
      // enkel beheerders komen voorbij het slot van MELK (dat toont zelf een nette melding aan wie niet mag)
      melkLeerkrachtSlot().then(() => { setTeacherReady(true); setIsTeacherStudioOpen(true); });
    }
  }, [modus]);

  useEffect(() => {
    if (modus !== 'leerling' && !(modus === 'leerkracht' && teacherReady)) return;
    (async () => {
      try {
        const response = await apiFetch('/api/load-library');
        if (response.ok) {
          const data = await response.json();
          setIsTestomgeving(data.productie === false);
          if (Array.isArray(data.stories)) {
            setStories(data.stories);
            try { localStorage.setItem('niveaulezer_stories', JSON.stringify(data.stories)); } catch (e) {}
          }
          if (Array.isArray(data.results)) setResults(data.results);
        } else if (response.status === 401) {
          setLibrarySyncError('Je aanmelding is verlopen. Meld opnieuw aan via MELK.');
        } else {
          setLibrarySyncError('Kon de teksten niet laden van de server - je ziet momenteel enkel de laatst bewaarde versie op dit toestel.');
        }
      } catch (e) {
        setLibrarySyncError('Geen verbinding met de server - je ziet momenteel enkel de laatst bewaarde versie op dit toestel.');
      } finally {
        hasLoadedFromServerRef.current = true;
        setIsSyncingLibrary(false);
        verwerkResultaatWachtrij();
      }
    })();
  }, [modus, teacherReady]);

  // Teksten bewaren op de server: ENKEL na een wijziging door de beheerder (nooit meer bij gewoon bezoek van een leerling),
  // met een korte wachttijd zodat een bulk-import één keer bewaard wordt. De server controleert bij MELK of je beheerder bent.
  const storiesRef = useRef(stories);
  storiesRef.current = stories;
  const [storiesDirty, setStoriesDirty] = useState(0);
  useEffect(() => {
    try { localStorage.setItem('niveaulezer_stories', JSON.stringify(stories)); } catch (e) {}
  }, [stories]);

  // De huidige teksten naar de server sturen en zeggen of de server het echt bevestigd heeft.
  const bewaarTekstenNu = async (): Promise<{ ok: boolean; fout?: string }> => {
    const standaardFout = 'Kon de teksten niet naar de server opslaan - probeer het later opnieuw of maak een JSON-back-up.';
    try {
      const response = await apiFetch('/api/save-library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stories: storiesRef.current })
      });
      if (response.ok) { setLibrarySyncError(null); return { ok: true }; }
      const d = await response.json().catch(() => ({}));
      setLibrarySyncError(d.error || standaardFout);
      return { ok: false, fout: d.error || standaardFout };
    } catch (e) {
      setLibrarySyncError(standaardFout);
      return { ok: false, fout: standaardFout };
    }
  };
  // Voor het Studio: even wachten tot de wijziging in de lijst staat, dan bewaren en het echte resultaat teruggeven.
  const bevestigTekstenBewaard = async () => {
    await new Promise(r => setTimeout(r, 150));
    return bewaarTekstenNu();
  };

  // Een gewone wijziging (ook bulk-imports) wordt na een korte wachttijd één keer bewaard.
  useEffect(() => {
    if (!storiesDirty || modus !== 'leerkracht') return;
    const t = setTimeout(() => { bewaarTekstenNu(); }, 1500);
    return () => clearTimeout(t);
  }, [storiesDirty, modus]);

  // Save teacher settings to localStorage
  useEffect(() => {
    localStorage.setItem('niveaulezer_teacher_settings', JSON.stringify(teacherSettings));
  }, [teacherSettings]);

  const handleUpdateAccessibility = (newSettings: Partial<AccessibilitySettings>) => {
    setAccessibilitySettings(prev => ({ ...prev, ...newSettings }));
  };

  const [textViews, setTextViews] = useState(1);   // hoe vaak de leerling de tekst zag (lezen + 'Bekijk de tekst')

  const handleSelectStory = (story: Story) => {
    setSelectedStory(story);
    setTextViews(1);
    setCurrentView('reading');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinishReading = (readingTimeSeconds: number, wordsRead: number, audioUrl?: string) => {
    setReadingSession({
      durationSeconds: Math.max(5, readingTimeSeconds),
      wordsRead,
      audioUrl
    });
    setCurrentView('quiz');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCompleteQuiz = (score: number, correctCount: number, answers: Record<string, number>) => {
    if (!selectedStory) return;

    const wpm = readingSession.durationSeconds > 5 
      ? Math.round((selectedStory.wordCount / readingSession.durationSeconds) * 60)
      : 80;

    // Generate positive growth feedback and tips
    let positiveFeedback = `Geweldige prestatie, ${studentName}! Je hebt de tekst "${selectedStory.title}" met veel aandacht gelezen en ${correctCount} van de ${selectedStory.questions.length} vragen correct beantwoord!`;
    const growthTips: string[] = [];

    if (score === 100) {
      positiveFeedback += ' Je behaalde een perfecte score van 100%! Je bent een echte leeskampioen!';
      growthTips.push('Je bent helemaal klaar voor een volgend AVI-niveau!');
      growthTips.push('Blijf elke dag 15 minuten lezen om je woordenschat rijk te houden.');
    } else if (score >= 60) {
      positiveFeedback += ' Heel knap doorgezet! Je begrijpt de kern van het verhaal al erg goed.';
      growthTips.push('Kijk bij twijfel even terug in de alinea waar het antwoord verstopt zit.');
      growthTips.push('Oefen met het hardop voorlezen met intonatie bij punten en komma\'s.');
    } else {
      positiveFeedback += ' Goed geprobeerd! Lezen is een spier die groeit door veel te oefenen.';
      growthTips.push('Gebruik de voorleesknop om mee te luisteren terwijl je meeleest.');
      growthTips.push('Klik op de gele woorden voor extra uitleg over moeilijke begrippen.');
    }

    const newResult: StudentResult = {
      id: `result-${Date.now()}`,
      studentName,
      studentKlas: studentProfile?.klas,
      storyId: selectedStory.id,
      storyTitle: selectedStory.title,
      storyCode: selectedStory.code,
      level: selectedStory.level,
      date: new Date().toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' }),
      durationSeconds: readingSession.durationSeconds,
      wordsRead: selectedStory.wordCount,
      wpm,
      score,
      correctAnswersCount: correctCount,
      totalQuestions: selectedStory.questions.length,
      answers,
      audioBlobUrl: readingSession.audioUrl,
      hasAudioRecording: !!readingSession.audioUrl,
      positiveFeedback,
      growthTips,
      badge: score >= 80 ? 'Goud' : score >= 60 ? 'Zilver' : 'Brons'
    };

    setResults(prev => [newResult, ...prev]);
    if (modus === 'leerling') {
      bewaarResultaat(newResult);                                   // eigen opslag (per stuk toegevoegd, met wachtrij)
      melkStuurResultaat(newResult, { bekeken: textViews });         // MELK-hart: één rij per afgewerkt pakket
    }
    setActiveReportResult(newResult);
  };

  const handleSaveStory = (storyToSave: Story) => {
    setStories(prev => {
      const idx = prev.findIndex(s => s.id === storyToSave.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = storyToSave;
        return copy;
      }
      return [storyToSave, ...prev];
    });
    setStoriesDirty(n => n + 1);
  };

  const handleDeleteStory = (storyId: string) => {
    setStories(prev => prev.filter(s => s.id !== storyId));
    setStoriesDirty(n => n + 1);
  };

  // Resultaten archiveren/verwijderen: eerst bij de server (beheerder), dan pas op het scherm.
  const wijzigResultaat = async (body: object, naLukken: () => void) => {
    try {
      const response = await apiFetch('/api/result-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (response.ok) naLukken();
      else setLibrarySyncError((await response.json().catch(() => ({}))).error || 'Het resultaat kon niet gewijzigd worden.');
    } catch (e) {
      setLibrarySyncError('Het resultaat kon niet gewijzigd worden (geen verbinding).');
    }
  };
  const handleArchiveResult = (resultId: string, archived: boolean) => {
    wijzigResultaat({ action: 'archive', id: resultId, archived }, () => setResults(prev => prev.map(r => r.id === resultId ? { ...r, archived } : r)));
  };

  const handleDeleteResult = (resultId: string) => {
    wijzigResultaat({ action: 'delete', id: resultId }, () => setResults(prev => prev.filter(r => r.id !== resultId)));
  };

  const handleImportLibrary = (importedStories: Story[]) => {
    setStories(importedStories);
    setStoriesDirty(n => n + 1);
  };

  // Filtered stories
  // Leerlingen (en de leerlingenweergave) zien nooit concepten; die staan enkel in de Studio.
  const zichtbareStories = stories.filter(isZichtbaar);
  const filteredStories = zichtbareStories.filter(story => {
    const matchesLevel = selectedLevelFilter === 'ALL' || story.level === selectedLevelFilter;
    const matchesSearch = !searchQuery.trim() || 
      story.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      story.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (story.category || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      story.content.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesLevel && matchesSearch;
  });

  // MELK-start stuurt de leerling door (omgeleid), of niemand is aangemeld.
  if (modus === 'omgeleid') return null;
  if (modus === 'geen' || !studentProfile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-amber-50/40">
        <div className="max-w-md bg-white rounded-3xl border border-stone-200 p-8 text-center">
          <div className="text-5xl mb-3">📚</div>
          <h1 className="text-xl font-black font-lexend text-stone-900 mb-2">NiveauLezer</h1>
          <p className="text-sm text-stone-600 mb-4">Meld je aan via MELK om te starten.</p>
          <a href="https://melk-start.netlify.app/?app=niveaulezer&terug=" onClick={(e) => { e.preventDefault(); location.replace('https://melk-start.netlify.app/?app=niveaulezer&terug=' + encodeURIComponent(location.origin + '/')); }} className="inline-block px-5 py-2.5 bg-amber-500 text-white rounded-xl font-bold font-lexend text-sm">Naar MELK</a>
        </div>
      </div>
    );
  }
  // Leerkrachtenzone: het slot van MELK toont zelf een scherm tot de beheerder is nagekeken.
  if (modus === 'leerkracht' && !teacherReady) return null;

  return (
    <div className="min-h-screen bg-stone-50/50 text-stone-900 font-sans flex flex-col">
      
      {/* Top Navbar */}
      <Navbar
        studentName={studentName}
        studentAvatar={studentProfile.avatar}
        onOpenTeacherStudio={modus === 'leerkracht' ? () => setIsTeacherStudioOpen(true) : undefined}
        totalStoriesCount={zichtbareStories.length}
      />

      {isTestomgeving && (
        <div className="bg-violet-100 border-b border-violet-300 text-violet-900 text-xs font-bold px-4 py-2 text-center">
          🧪 Testversie: hier worden geen teksten of afbeeldingen bewaard. Resultaten gaan naar een aparte test-opslag.
        </div>
      )}

      {/* Library sync warning - only shown if server sync actually fails */}
      {librarySyncError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full mt-3">
          <div className="bg-red-50 border border-red-200 text-red-800 text-xs font-bold px-4 py-2.5 rounded-2xl flex items-center justify-between gap-3 flex-wrap">
            <span>⚠️ {librarySyncError}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setLibrarySyncError(null)}
                className="text-red-400 hover:text-red-700 cursor-pointer"
                aria-label="Sluiten"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main View Router */}
      {currentView === 'overview' && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full">
          
          {/* Pedagogical Banner */}
          <div className="bg-gradient-to-r from-amber-500 via-amber-400 to-amber-300 rounded-3xl p-6 sm:p-10 text-white shadow-lg mb-8 relative overflow-hidden">
            <div className="relative z-10 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-white text-xs font-black uppercase tracking-wider mb-3 font-lexend backdrop-blur-xs">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Niveaulezen • Stap voor stap groeien</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-black font-lexend leading-tight tracking-tight mb-3">
                Kies een verhaal op jouw niveau! 🚀
              </h1>
              <p className="text-amber-950 text-sm sm:text-base font-medium leading-relaxed">
                Lezen is als sporten voor je hersenen. Kies een tekst die goed bij jou past: niet te makkelijk, niet te moeilijk, maar precies goed!
              </p>
            </div>
            {/* Mascot visual */}
            <div className="hidden lg:block absolute right-8 bottom-0 text-9xl transform translate-y-4 select-none opacity-90">
              🦉
            </div>
          </div>

          {/* Filter Bar & Search */}
          <div className="space-y-4 mb-8">
            
            {/* Search and Quick Filters */}
            <div className="flex flex-wrap items-center gap-3">
              
              {/* Level Selector Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setSelectedLevelFilter('ALL')}
                  className={`px-4 py-2 rounded-2xl text-xs font-extrabold font-lexend transition-all shrink-0 cursor-pointer ${
                    selectedLevelFilter === 'ALL'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-white text-stone-700 hover:bg-amber-100 border border-stone-200'
                  }`}
                >
                  Alle Niveaus ({zichtbareStories.length})
                </button>

                {AVI_LEVEL_LIST.map(lvl => {
                  const count = zichtbareStories.filter(s => s.level === lvl).length;
                  const isSelected = selectedLevelFilter === lvl;
                  const levelColor = AVI_COLORS[lvl];

                  return (
                    <button
                      key={lvl}
                      onClick={() => setSelectedLevelFilter(lvl)}
                      className={`px-3.5 py-2 rounded-2xl text-xs font-black uppercase tracking-wider font-lexend transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
                        isSelected
                          ? `${levelColor.badge} shadow-xs ring-2 ring-amber-400`
                          : 'bg-white text-stone-700 hover:bg-stone-100 border border-stone-200'
                      }`}
                    >
                      <span>{lvl}</span>
                      {count > 0 && <span className="opacity-70 text-[10px]">({count})</span>}
                    </button>
                  );
                })}
              </div>

              {/* Search Bar */}
              <div className="relative w-full sm:w-72 sm:ml-auto">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Zoek titel, code of trefwoord..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-white border border-stone-200 rounded-2xl text-xs sm:text-sm outline-hidden focus:ring-2 focus:ring-amber-500 shadow-2xs"
                />
              </div>

            </div>

          </div>

          {/* Stories Grid */}
          {filteredStories.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-stone-200">
              <div className="text-4xl mb-3">🔍</div>
              <h3 className="text-lg font-bold text-stone-800 font-lexend">Geen teksten gevonden</h3>
              <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
                Er zijn geen verhalen die overeenkomen met je zoekopdracht of gekozen niveau.
              </p>
              <button
                onClick={() => {
                  setSelectedLevelFilter('ALL');
                  setSearchQuery('');
                }}
                className="mt-4 px-4 py-2 bg-amber-500 text-white rounded-xl text-xs font-bold font-lexend cursor-pointer"
              >
                Toon alle verhalen
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredStories.map(story => {
                const latestResult = modus === 'leerling' ? results.find(r => r.storyId === story.id) : undefined;   // een leerling krijgt van de server enkel zijn eigen resultaten
                return (
                  <StoryCard
                    key={story.id}
                    story={story}
                    latestResult={latestResult}
                    onSelectStory={handleSelectStory}
                  />
                );
              })}
            </div>
          )}

        </main>
      )}

      {currentView === 'reading' && selectedStory && (
        <ReadingView
          story={selectedStory}
          settings={accessibilitySettings}
          onUpdateSettings={handleUpdateAccessibility}
          voices={voices}
          onFinishReading={handleFinishReading}
          onBackToOverview={() => setCurrentView('overview')}
        />
      )}

      {currentView === 'quiz' && selectedStory && (
        <QuizView
          story={selectedStory}
          readingTimeSeconds={readingSession.durationSeconds}
          recordedAudioUrl={readingSession.audioUrl}
          onCompleteQuiz={handleCompleteQuiz}
          onReturnToReading={() => { setTextViews(n => n + 1); setCurrentView('reading'); }}
          onViewText={() => setTextViews(n => n + 1)}
        />
      )}

      {/* Growth Report & Diploma Modal */}
      {activeReportResult && (
        <ReportModal
          result={activeReportResult}
          teacherSettings={teacherSettings}
          onClose={() => setActiveReportResult(null)}
          onSelectNewStory={() => {
            setActiveReportResult(null);
            setCurrentView('overview');
          }}
          onRetryStory={() => {
            setTextViews(n => n + 1);
            setActiveReportResult(null);
            setCurrentView('reading');
          }}
        />
      )}

      {/* Teacher Management Studio (Meester Frank) */}
      {isTeacherStudioOpen && (
        <TeacherStudio
          stories={stories}
          results={results}
          teacherSettings={teacherSettings}
          onUpdateTeacherSettings={setTeacherSettings}
          onSaveStory={handleSaveStory}
          onBevestigBewaard={bevestigTekstenBewaard}
          onDeleteStory={handleDeleteStory}
          onImportLibrary={handleImportLibrary}
          onArchiveResult={handleArchiveResult}
          onDeleteResult={handleDeleteResult}
          onClose={() => setIsTeacherStudioOpen(false)}
        />
      )}

      {/* Friendly Reading Mascot */}
      <ReadingBuddy studentName={studentName} />

      {/* Footer */}
      <footer className="mt-auto py-6 border-t border-stone-200 bg-white text-center text-xs text-stone-500 font-medium">
        <p>
          NiveauLezer
        </p>
      </footer>

    </div>
  );
}
