import React, { useState, useRef, useMemo } from 'react';
import { Story, AviLevel, TeacherSettings, StudentResult, DifficultWord, Question } from '../types';
import { apiFetch } from '../utils/melk';
import { voerAITaakUit } from '../utils/aitaak';
import { controleerTekst } from '../utils/controle';
import { maakNiveauHulp, meetBibliotheek } from '../utils/niveauhulp';
import { citoVergelijking } from '../utils/cito';
import { bestaandeLabels, maakOpruimVoorstel, normaliseerLabels, pasOpruimingToe, tekstMetCode, volgendeCode, OpruimWijziging } from '../utils/codes';
import { calculateAviLevel, AVI_COLORS, stripInlineImages } from '../utils/aviCalculator';
import { 
  Plus, 
  Sparkles, 
  Download, 
  Upload, 
  Trash2, 
  Edit3, 
  CheckCircle, 
  BookOpen, 
  Layers, 
  Settings, 
  Users, 
  Link as LinkIcon, 
  Save, 
  X, 
  AlertCircle, 
  Check,
  RefreshCw,
  Search,
  ExternalLink,
  Volume2
} from 'lucide-react';

interface TeacherStudioProps {
  stories: Story[];
  results: StudentResult[];
  teacherSettings: TeacherSettings;
  onUpdateTeacherSettings: (settings: TeacherSettings) => void;
  onSaveStory: (story: Story) => void;
  onDeleteStory: (storyId: string) => void;
  onImportLibrary: (stories: Story[]) => void;
  onArchiveResult: (resultId: string, archived: boolean) => void;
  onDeleteResult: (resultId: string) => void;
  onClose: () => void;
  onBevestigBewaard?: () => Promise<{ ok: boolean; fout?: string }>;
}

export const TeacherStudio: React.FC<TeacherStudioProps> = ({
  stories,
  results,
  teacherSettings,
  onUpdateTeacherSettings,
  onSaveStory,
  onDeleteStory,
  onImportLibrary,
  onArchiveResult,
  onDeleteResult,
  onClose,
  onBevestigBewaard
}) => {
  const [activeTab, setActiveTab] = useState<'import' | 'plakken' | 'generator' | 'editor' | 'results' | 'settings'>('import');
  
  // Import tab state
  const [importUrl, setImportUrl] = useState('');
  const [importRawText, setImportRawText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  // Bulk import (multiple Hot Potatoes files at once)
  interface BulkImportItem {
    id: string;
    fileName: string;
    rawContent: string;
    status: 'pending' | 'processing' | 'done' | 'error';
    story?: Story;
    usedFallback?: boolean;
    errorMsg?: string;
    selected: boolean;
  }
  const [bulkItems, setBulkItems] = useState<BulkImportItem[]>([]);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const bulkFileInputRef = useRef<HTMLInputElement>(null);

  // AI Generator state
  const [genLevel, setGenLevel] = useState<AviLevel>('M4');
  const [genTheme, setGenTheme] = useState('Avontuur en vriendschap');
  const [genExtraPrompt, setGenExtraPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Manual Editor state
  const [editingStory, setEditingStory] = useState<Story | null>(null);
  const [editorTitle, setEditorTitle] = useState('');
  const [editorCode, setEditorCode] = useState('');
  const [editorCategory, setEditorCategory] = useState('');
  const [editorConcept, setEditorConcept] = useState(false);
  const [editorTekstsoort, setEditorTekstsoort] = useState('');
  // Tekst plakken / reeks concepten
  const [plakTekst, setPlakTekst] = useState('');
  const [plakLevel, setPlakLevel] = useState<AviLevel | ''>('');
  const [plakBezig, setPlakBezig] = useState(false);
  const [plakStatus, setPlakStatus] = useState('');
  const [genStatus, setGenStatus] = useState('');
  const [plakFout, setPlakFout] = useState<string | null>(null);
  const [genCount, setGenCount] = useState(1);
  const [genResultaat, setGenResultaat] = useState<{ story: Story; gemeten: string; niveauVerschil: number; bijgestuurd: boolean }[]>([]);
  const [genMelding, setGenMelding] = useState<string | null>(null);
  const [aiOpmerkingen, setAiOpmerkingen] = useState<string[]>([]);
  const [opruimBezig, setOpruimBezig] = useState(false);
  const [opruimMelding, setOpruimMelding] = useState<string | null>(null);
  const [opruimVoorstel, setOpruimVoorstel] = useState<{ wijzigingen: OpruimWijziging[]; blijftDubbel: { code: string; titels: string[] }[] } | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [editorImage, setEditorImage] = useState('');
  const [editorLevel, setEditorLevel] = useState<AviLevel>('M4');
  const [editorDiffWords, setEditorDiffWords] = useState<DifficultWord[]>([]);
  const [editorQuestions, setEditorQuestions] = useState<Question[]>([]);
  const [newWord, setNewWord] = useState({ word: '', definition: '', example: '', emoji: '📖' });
  interface BackupSummary { index: number; timestamp: string; count: number; }
  const [backups, setBackups] = useState<BackupSummary[]>([]);
  const [dagBackups, setDagBackups] = useState<{ sleutel: string; dag: string; timestamp: string; count: number }[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);

  // Stap 0: alleen-lezen gegevenscontrole
  const [dataCheck, setDataCheck] = useState<any | null>(null);
  const [isCheckingData, setIsCheckingData] = useState(false);
  const [dataCheckError, setDataCheckError] = useState<string | null>(null);

  const handleCheckData = async () => {
    setIsCheckingData(true);
    setDataCheckError(null);
    try {
      const response = await apiFetch('/api/check-data');
      if (!response.ok) throw new Error('De controle is mislukt.');
      setDataCheck(await response.json());
    } catch (err: any) {
      setDataCheckError(err.message || 'De controle is mislukt.');
    } finally {
      setIsCheckingData(false);
    }
  };

  const handleExportResultsJSON = () => {
    const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `niveaulezer-resultaten-volledig-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleClearAllStories = () => {
    const confirmed = window.confirm(
      `Dit verwijdert al je ${stories.length} teksten in één keer. Er wordt automatisch nog een back-up van de huidige staat bewaard, maar doe dit alleen als je zeker bent. Doorgaan?`
    );
    if (!confirmed) return;
    onImportLibrary([]);
    setImportSuccess('Bibliotheek geleegd. Je kan nu opnieuw importeren.');
  };

  const handleLoadBackups = async () => {
    setIsLoadingBackups(true);
    setBackupError(null);
    try {
      const response = await apiFetch('/api/list-backups');
      if (!response.ok) throw new Error('Kon de back-ups niet ophalen.');
      const data = await response.json();
      setBackups(data.backups || []);
      setDagBackups(data.dagen || []);
    } catch (err: any) {
      setBackupError(err.message || 'Kon de back-ups niet ophalen.');
    } finally {
      setIsLoadingBackups(false);
    }
  };

  const handleRestoreBackup = async (index: number, dagSleutel?: string) => {
    const confirmed = window.confirm(
      'Dit vervangt je huidige volledige bibliotheek door deze oudere versie. Weet je het zeker?'
    );
    if (!confirmed) return;

    setIsRestoringBackup(true);
    setBackupError(null);
    try {
      const response = await apiFetch('/api/restore-backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dagSleutel ? { dag: dagSleutel } : { index })
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Herstellen is mislukt.');
      const data = await response.json();
      if (Array.isArray(data.stories)) {
        onImportLibrary(data.stories);
        setImportSuccess(`Bibliotheek hersteld naar de versie van ${new Date((dagSleutel ? dagBackups.find(d => d.sleutel === dagSleutel)?.timestamp : backups[index]?.timestamp) || Date.now()).toLocaleString('nl-BE')}.`);
      }
    } catch (err: any) {
      setBackupError(err.message || 'Herstellen is mislukt.');
    } finally {
      setIsRestoringBackup(false);
    }
  };
  const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);
  const [genQuestionsError, setGenQuestionsError] = useState<string | null>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const coverImageFileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);

  // Uploads a File to the upload-image function and returns the resulting URL
  const uploadImageFile = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataUrl = reader.result as string;
          const base64 = dataUrl.split(',')[1];
          const response = await apiFetch('/api/upload-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageBase64: base64, filename: file.name, contentType: file.type })
          });
          if (!response.ok) {
            const err = await response.json().catch(() => null);
            throw new Error(err?.error || 'Uploaden mislukt.');
          }
          const data = await response.json();
          resolve(data.url);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Kon het bestand niet lezen.'));
      reader.readAsDataURL(file);
    });
  };

  // Insert an inline image (uploaded via file picker) at the cursor position in the content textarea
  const handleInsertImageInText = () => {
    imageFileInputRef.current?.click();
  };

  const handleImageFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // reset so selecting the same file again still fires onChange
    if (!file) return;

    setIsUploadingImage(true);
    setImageUploadError(null);

    try {
      const url = await uploadImageFile(file);
      const alt = window.prompt('Korte beschrijving van de afbeelding (optioneel, voor leerlingen met een screenreader):') || '';
      const snippet = `\n\n![${alt.trim()}](${url})\n\n`;
      const textarea = contentTextareaRef.current;

      if (textarea) {
        const start = textarea.selectionStart ?? editorContent.length;
        const end = textarea.selectionEnd ?? editorContent.length;
        const newContent = editorContent.slice(0, start) + snippet + editorContent.slice(end);
        setEditorContent(newContent);
        requestAnimationFrame(() => {
          textarea.focus();
          const cursorPos = start + snippet.length;
          textarea.setSelectionRange(cursorPos, cursorPos);
        });
      } else {
        setEditorContent(prev => prev + snippet);
      }
    } catch (err: any) {
      setImageUploadError(err.message || 'Uploaden van de afbeelding is mislukt.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleCoverImageFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingImage(true);
    setImageUploadError(null);

    try {
      const url = await uploadImageFile(file);
      setEditorImage(url);
    } catch (err: any) {
      setImageUploadError(err.message || 'Uploaden van de afbeelding is mislukt.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Ask AI to suggest comprehension questions + difficult words for the current text
  const [aiQuestionCount, setAiQuestionCount] = useState(5);

  const handleGenerateQuestionsForText = async () => {
    if (!editorContent.trim()) {
      setGenQuestionsError('Voeg eerst een leestekst toe voor je vragen laat genereren.');
      return;
    }

    setIsGeneratingQuestions(true);
    setGenQuestionsError(null);

    try {
      const response = await apiFetch('/api/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: stripInlineImages(editorContent),
          level: editorLevel,
          existingQuestionCount: editorQuestions.length,
          questionCount: aiQuestionCount
        })
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || 'Deze functie heeft een AI-server nodig die hier niet beschikbaar is.');
      }

      const data = await response.json();
      if (data.data) {
        const suggested = data.data;
        const newQuestions: Question[] = (suggested.questions || []).map((q: any, idx: number) => ({
          id: `q-${Date.now()}-${idx}`,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          type: (q.type === 'vocabulary' ? 'vocabulary' : 'comprehension') as 'comprehension' | 'vocabulary'
        }));
        setEditorQuestions(prev => [...prev, ...newQuestions]);

        const newWords: DifficultWord[] = (suggested.difficultWords || []).map((w: any) => ({
          word: w.word,
          definition: w.definition,
          example: w.example,
          emoji: w.emoji,
          syllableSplit: w.syllableSplit
        }));
        // Avoid adding duplicate words that are already in the list
        setEditorDiffWords(prev => {
          const existingLower = new Set(prev.map(w => w.word.toLowerCase()));
          const filtered = newWords.filter(w => !existingLower.has(w.word.toLowerCase()));
          return [...prev, ...filtered];
        });
      } else {
        throw new Error('Geen bruikbare AI-respons ontvangen.');
      }
    } catch (err: any) {
      setGenQuestionsError(err.message || 'Fout bij het genereren van vragen. Voeg zelf vragen toe hieronder.');
    } finally {
      setIsGeneratingQuestions(false);
    }
  };

  // Settings tab state
  const [teacherName, setTeacherName] = useState(teacherSettings.teacherName);
  const [teacherEmail, setTeacherEmail] = useState(teacherSettings.teacherEmail);
  const [schoolName, setSchoolName] = useState(teacherSettings.schoolName);
  const [className, setClassName] = useState(teacherSettings.className);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const aviLevels: AviLevel[] = ['AVI Start', 'M3', 'E3', 'M4', 'E4', 'M5', 'E5', 'M6', 'E6', 'M7', 'E7', 'Plus'];

  // Quick live readability calculation
  const liveMetrics = calculateAviLevel(editorContent);
  const bibliotheekMetingen = useMemo(() => meetBibliotheek(stories), [stories]);

  // Import Hot Potatoes
  const handleImportHotPotatoes = async () => {
    if (!importRawText.trim() && !importUrl.trim()) {
      setImportError('Voer een URL of de tekst/HTML van de Hot Potatoes oefening in.');
      return;
    }

    setIsImporting(true);
    setImportError(null);
    setImportSuccess(null);

    try {
      let contentToParse = importRawText;
      let detectedTitle = '';

      if (importUrl.includes('smijneigenleerkrachtta')) {
        // Extract title from URL slug if provided
        const slug = importUrl.split('/').pop() || '';
        detectedTitle = slug.replace(/^tk\d+-\d+-/, '').replace(/-/g, ' ');
      }

      const response = await apiFetch('/api/parse-hotpotatoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawContent: contentToParse || `Titel: ${detectedTitle}\nLink: ${importUrl}`,
          sourceUrl: importUrl
        })
      });

      if (!response.ok) {
        throw new Error('Fout bij verwerken via AI service.');
      }

      const data = await response.json();
      if (data.data) {
        const parsed = data.data;
        const newStory: Story = {
          id: `story-imported-${Date.now()}`,
          code: volgendeCode((parsed.level as AviLevel) || 'M4', stories),
          title: parsed.title || detectedTitle || 'Geïmporteerde tekst',
          level: (parsed.level as AviLevel) || 'M4',
          category: normaliseerLabels(parsed.category || '', bestaandeLabels(stories)),
          status: 'concept',
          content: parsed.content || importRawText,
          image: parsed.image || 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=800&auto=format&fit=crop&q=80',
          readingTimeMinutes: Math.max(1, Math.round((parsed.content?.split(/\s+/).length || 100) / 75)),
          wordCount: parsed.content?.split(/\s+/).length || 100,
          difficultWords: parsed.difficultWords || [],
          questions: parsed.questions || [],
          sourceUrl: importUrl,
          createdDate: new Date().toISOString().split('T')[0]
        };

        onSaveStory(newStory);
        setImportSuccess(`Tekst "${newStory.title}" (${newStory.level}) geïmporteerd als CONCEPT. Leerlingen zien ze pas na jouw goedkeuring (Handmatig invoeren > vink 'Concept' uit).`);
        setImportRawText('');
        setImportUrl('');
      }
    } catch (err: any) {
      console.error('Import error:', err);
      // Fallback: create from raw text directly
      const metrics = calculateAviLevel(importRawText);
      const fallbackStory: Story = {
        id: `story-imported-${Date.now()}`,
        code: volgendeCode(metrics.level, stories),
        status: 'concept',
        title: importUrl.split('/').pop()?.replace(/-/g, ' ') || 'Nieuwe Leesoefening',
        level: metrics.level,
        category: '',
        content: importRawText,
        image: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?w=800&auto=format&fit=crop&q=80',
        readingTimeMinutes: Math.max(1, Math.round(metrics.wordCount / 75)),
        wordCount: metrics.wordCount,
        difficultWords: [
          { word: 'voorbeeld', definition: 'Iets wat laat zien hoe het moet.', emoji: '📖' }
        ],
        questions: [
          {
            id: 'q1',
            question: 'Waarover gaat deze tekst?',
            options: ['Over het hoofdthema in het verhaal', 'Over een kasteel', 'Over de school', 'Over sport'],
            correctIndex: 0,
            explanation: 'Het juiste antwoord vind je in het begin van de tekst.',
            type: 'comprehension'
          }
        ],
        sourceUrl: importUrl,
        createdDate: new Date().toISOString().split('T')[0]
      };
      onSaveStory(fallbackStory);
      setImportSuccess(`Tekst opgeslagen als niveau ${metrics.level} (basisimport, zonder AI). Pas de moeilijke woorden en vragen zeker nog aan via "Handmatig invoeren".`);
    } finally {
      setIsImporting(false);
    }
  };

  // Bulk import: read selected files into the queue
  const handleBulkFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    e.target.value = '';
    if (!files.length) return;

    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        const rawContent = String(reader.result || '');
        setBulkItems(prev => [...prev, {
          id: `bulk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: file.name,
          rawContent,
          status: 'pending',
          selected: true
        }]);
      };
      reader.readAsText(file);
    });
  };

  const handleRemoveBulkItem = (id: string) => {
    setBulkItems(prev => prev.filter(item => item.id !== id));
  };

  const handleToggleBulkItemSelected = (id: string) => {
    setBulkItems(prev => prev.map(item => item.id === id ? { ...item, selected: !item.selected } : item));
  };

  // Process every pending item in the bulk queue, one at a time (sequential -
  // safer for the AI service than firing them all at once)
  const handleProcessBulkImport = async () => {
    setIsBulkProcessing(true);

    // Snapshot the current pending items to process, in order
    const pendingIds = bulkItems.filter(i => i.status === 'pending').map(i => i.id);

    for (const id of pendingIds) {
      setBulkItems(prev => prev.map(item => item.id === id ? { ...item, status: 'processing' } : item));

      const current = bulkItems.find(i => i.id === id);
      const rawContent = current?.rawContent || '';
      const fileName = current?.fileName || 'tekst';

      try {
        const response = await apiFetch('/api/parse-hotpotatoes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rawContent, sourceUrl: fileName })
        });

        if (!response.ok) throw new Error('AI-service niet beschikbaar.');

        const data = await response.json();
        if (!data.data) throw new Error('Geen bruikbare AI-respons.');

        const parsed = data.data;
        const newStory: Story = {
          id: `story-imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          code: '',
          status: 'concept',
          title: parsed.title || fileName.replace(/\.(htm|html|txt)$/i, ''),
          level: (parsed.level as AviLevel) || 'M4',
          category: normaliseerLabels(parsed.category || '', bestaandeLabels(stories)),
          content: parsed.content || rawContent,
          image: parsed.image || 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=800&auto=format&fit=crop&q=80',
          readingTimeMinutes: Math.max(1, Math.round((parsed.content?.split(/\s+/).length || 100) / 75)),
          wordCount: parsed.content?.split(/\s+/).length || 100,
          difficultWords: parsed.difficultWords || [],
          questions: parsed.questions || [],
          sourceUrl: fileName,
          createdDate: new Date().toISOString().split('T')[0]
        };

        setBulkItems(prev => prev.map(item => item.id === id ? { ...item, status: 'done', story: newStory } : item));
      } catch (err: any) {
        // Fallback: build a basic story from the raw text so nothing is lost,
        // same approach as the single-file import.
        const metrics = calculateAviLevel(rawContent);
        const fallbackStory: Story = {
          id: `story-imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          code: '',
          status: 'concept',
          title: fileName.replace(/\.(htm|html|txt)$/i, '').replace(/-/g, ' '),
          level: metrics.level,
          category: '',
          content: rawContent,
          image: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?w=800&auto=format&fit=crop&q=80',
          readingTimeMinutes: Math.max(1, Math.round(metrics.wordCount / 75)),
          wordCount: metrics.wordCount,
          difficultWords: [
            { word: 'voorbeeld', definition: 'Iets wat laat zien hoe het moet.', emoji: '📖' }
          ],
          questions: [
            {
              id: 'q1',
              question: 'Waarover gaat deze tekst?',
              options: ['Over het hoofdthema in het verhaal', 'Over een kasteel', 'Over de school', 'Over sport'],
              correctIndex: 0,
              explanation: 'Het juiste antwoord vind je in het begin van de tekst.',
              type: 'comprehension'
            }
          ],
          sourceUrl: fileName,
          createdDate: new Date().toISOString().split('T')[0]
        };

        setBulkItems(prev => prev.map(item => item.id === id
          ? { ...item, status: 'done', story: fallbackStory, usedFallback: true, errorMsg: err.message }
          : item
        ));
      }
    }

    setIsBulkProcessing(false);
  };

  const handleSaveAllBulkItems = () => {
    const toSave = bulkItems.filter(i => i.status === 'done' && i.selected && i.story);
    const gebruikt: string[] = [];
    toSave.forEach(item => {
      if (!item.story) return;
      const code = volgendeCode(item.story.level, stories, gebruikt);
      gebruikt.push(code);
      onSaveStory({ ...item.story, code, status: 'concept' });
    });
    setBulkItems(prev => prev.filter(item => !(item.status === 'done' && item.selected)));
    setImportSuccess(`${toSave.length} teksten opgeslagen als CONCEPT. Leerlingen zien ze pas na jouw goedkeuring.`);
  };

  // Generate Story with AI
  const handleGenerateStory = async () => {
    setIsGenerating(true);
    setGenError(null);
    setGenStatus('De AI is bezig… dit kan tot enkele minuten duren');
    setGenMelding(null);
    setGenResultaat([]);

    try {
      const data = await voerAITaakUit('generate-story', {
        level: genLevel,
        theme: genTheme,
        extraPrompt: genExtraPrompt,
        count: genCount
      }, 'Wacht een minuut en klik opnieuw.', setGenStatus);
      const lijst: any[] = Array.isArray(data.stories) ? data.stories : (data.data ? [data.data] : []);
      if (!lijst.length) throw new Error('Geen bruikbare AI-respons ontvangen.');

      // Alles wordt een CONCEPT met een unieke code en zonder omslagfoto: jij keurt goed.
      const gebruikteCodes: string[] = [];
      const labelsBekend = bestaandeLabels(stories);
      const gemaakt = lijst.map((gen, idx) => {
        const code = volgendeCode(genLevel, stories, gebruikteCodes);
        gebruikteCodes.push(code);
        const aantalWoorden = stripInlineImages(gen.content).split(/\s+/).filter(Boolean).length;
        const story: Story = {
          id: `story-ai-${Date.now()}-${idx}`,
          code,
          title: gen.title,
          level: genLevel,
          category: normaliseerLabels((gen.labels || []).join(', '), labelsBekend),
          content: gen.content,
          readingTimeMinutes: Math.max(1, Math.round(aantalWoorden / 75)),
          wordCount: aantalWoorden,
          difficultWords: gen.difficultWords || [],
          questions: gen.questions || [],
          status: 'concept',
          createdDate: new Date().toISOString().split('T')[0]
        };
        return { story, gemeten: gen.gemeten as string, niveauVerschil: Number(gen.niveauVerschil) || 0, bijgestuurd: !!gen.bijgestuurd };
      });
      gemaakt.forEach(g => onSaveStory(g.story));
      setGenResultaat(gemaakt);
      const r = onBevestigBewaard ? await onBevestigBewaard() : { ok: true };
      setGenMelding(r.ok
        ? `${gemaakt.length} concept(en) gemaakt en bewaard (door de server bevestigd). Leerlingen zien ze pas na jouw goedkeuring.`
        : `Let op: de concepten zijn NIET op de server bewaard. ${r.fout || ''}`);
    } catch (err: any) {
      console.error(err);
      setGenError(err.message || 'Kon verhaal niet genereren met AI.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Een aangeleverde tekst (mag rommelig zijn) omzetten in een concept
  const handlePlakVerwerk = async () => {
    setPlakBezig(true);
    setPlakFout(null);
    setPlakStatus('De AI is bezig… dit kan tot enkele minuten duren');
    try {
      const d = (await voerAITaakUit('verwerk-tekst', { rawText: plakTekst }, 'Je tekst is niet verloren. Wacht een minuut en klik opnieuw.', setPlakStatus)).data;
      if (!d?.content) throw new Error('Geen bruikbare tekst ontvangen.');
      const gemeten = calculateAviLevel(d.content).level;
      const level: AviLevel = plakLevel || gemeten;
      const aantalWoorden = stripInlineImages(d.content).split(/\s+/).filter(Boolean).length;
      const story: Story = {
        id: `story-plak-${Date.now()}`,
        code: volgendeCode(level, stories),
        title: d.title || 'Nieuwe tekst',
        level,
        category: '',
        content: d.content,
        readingTimeMinutes: Math.max(1, Math.round(aantalWoorden / 75)),
        wordCount: aantalWoorden,
        difficultWords: d.difficultWords || [],
        questions: d.questions || [],
        status: 'concept',
        createdDate: new Date().toISOString().split('T')[0]
      };
      onSaveStory(story);
      const r = onBevestigBewaard ? await onBevestigBewaard() : { ok: true };
      const opm: string[] = [...(d.opmerkingen || [])];
      if (!r.ok) opm.unshift(`Let op: het concept is NIET op de server bewaard. ${r.fout || ''}`);
      setPlakTekst('');
      openInEditor(story, opm);
    } catch (err: any) {
      setPlakFout(err.message || 'De tekst kon niet verwerkt worden.');
    } finally {
      setPlakBezig(false);
    }
  };

  const openInEditor = (story?: Story, opmerkingen: string[] = []) => {
    setAiOpmerkingen(opmerkingen);
    if (story) {
      setEditingStory(story);
      setEditorTitle(story.title);
      setEditorCode(story.code);
      setEditorCategory(story.category || '');
      setEditorConcept(story.status === 'concept');
      setEditorTekstsoort(story.tekstsoort || '');
      setEditorContent(story.content);
      setEditorImage(story.image || '');
      setEditorLevel(story.level);
      setEditorDiffWords(story.difficultWords || []);
      setEditorQuestions(story.questions || []);
    } else {
      setEditingStory(null);
      setEditorTitle('');
      setEditorCode(''); // leeg = automatisch een unieke code (bv. M4-024) bij het bewaren
      setEditorCategory('');
      setEditorConcept(false);
      setEditorTekstsoort('');
      setEditorContent('');
      setEditorImage('https://images.unsplash.com/photo-1512820790803-83ca734da794?w=800&auto=format&fit=crop&q=80');
      setEditorLevel('M4');
      setEditorDiffWords([]);
      setEditorQuestions([]);
    }
    setActiveTab('editor');
  };

  const handleSaveEditorStory = async () => {
    if (!editorTitle.trim() || !editorContent.trim()) {
      alert('Titel en inhoud zijn verplicht.');
      return;
    }

    // Code: leeg = automatisch een unieke code; een code die al bij een andere tekst hoort wordt geweigerd
    // (tenzij het de al bestaande code van deze tekst is: oude dubbele codes blokkeren het bewaren niet).
    let code = editorCode.trim();
    if (!code) {
      code = volgendeCode(editorLevel, stories);
    } else if (code.toUpperCase() !== (editingStory?.code || '').trim().toUpperCase()) {
      const andere = tekstMetCode(code, stories, editingStory?.id);
      if (andere) {
        alert(`De code ${code} hoort al bij "${andere.title}". Kies een andere code, of laat het veld leeg voor een automatische code.`);
        return;
      }
    }
    const aantalWoorden = stripInlineImages(editorContent).split(/\s+/).filter(Boolean).length;

    const storyToSave: Story = {
      ...(editingStory || {}),
      id: editingStory?.id || `story-${Date.now()}`,
      code,
      title: editorTitle.trim(),
      level: editorLevel,
      category: normaliseerLabels(editorCategory, bestaandeLabels(stories)),
      content: editorContent.trim(),
      image: editorImage.trim() || undefined,
      readingTimeMinutes: Math.max(1, Math.round(aantalWoorden / 75)),
      wordCount: aantalWoorden,
      difficultWords: editorDiffWords,
      questions: editorQuestions,
      ...(editorTekstsoort ? { tekstsoort: editorTekstsoort } : {}),
      status: editorConcept ? 'concept' : (editingStory?.status === 'concept' ? 'goedgekeurd' : editingStory?.status),
      createdDate: editingStory?.createdDate || new Date().toISOString().split('T')[0]
    };
    if (!storyToSave.status) delete storyToSave.status;

    onSaveStory(storyToSave);
    // Pas "opgeslagen" zeggen als de server het echt bevestigd heeft.
    const r = onBevestigBewaard ? await onBevestigBewaard() : { ok: true };
    if (r.ok) { setEditingStory(storyToSave); setEditorCode(storyToSave.code); setEditorCategory(storyToSave.category); }
    alert(r.ok ? (storyToSave.status === 'concept' ? 'Concept opgeslagen (door de server bevestigd). Leerlingen zien deze tekst nog niet.' : 'Tekst opgeslagen in de bibliotheek (door de server bevestigd).') : `Let op: de tekst is NIET op de server bewaard.\n\n${r.fout || ''}`);
  };

  const handleAddDifficultWord = () => {
    if (!newWord.word.trim() || !newWord.definition.trim()) return;
    setEditorDiffWords(prev => [...prev, { ...newWord }]);
    setNewWord({ word: '', definition: '', example: '', emoji: '📖' });
  };

  // Bulk-add difficult words: one per line, format "woord: uitleg" with
  // optional " | voorbeeldzin | emoji" extras.
  const [bulkWordsText, setBulkWordsText] = useState('');
  const [bulkWordsMessage, setBulkWordsMessage] = useState<string | null>(null);

  const handleBulkAddWords = () => {
    const lines = bulkWordsText.split('\n').map(l => l.trim()).filter(Boolean);
    const parsed: DifficultWord[] = [];
    let skipped = 0;

    lines.forEach(line => {
      const parts = line.split('|').map(p => p.trim());
      const first = parts[0];
      const colonIdx = first.indexOf(':');
      if (colonIdx === -1) { skipped++; return; }

      const word = first.slice(0, colonIdx).trim();
      const definition = first.slice(colonIdx + 1).trim();
      if (!word || !definition) { skipped++; return; }

      parsed.push({
        word,
        definition,
        example: parts[1] || undefined,
        emoji: parts[2] || '📖',
        syllableSplit: parts[3] || undefined
      });
    });

    if (parsed.length === 0) {
      setBulkWordsMessage('Geen geldige regels herkend. Gebruik het formaat "woord: uitleg" per regel.');
      return;
    }

    setEditorDiffWords(prev => {
      const existingLower = new Set(prev.map(w => w.word.toLowerCase()));
      const filtered = parsed.filter(w => !existingLower.has(w.word.toLowerCase()));
      return [...prev, ...filtered];
    });

    const addedCount = parsed.length;
    setBulkWordsMessage(
      `${addedCount} woord(en) toegevoegd.${skipped > 0 ? ` ${skipped} regel(s) overgeslagen (verkeerd formaat).` : ''}`
    );
    setBulkWordsText('');
  };

  const handleRemoveDifficultWord = (index: number) => {
    setEditorDiffWords(prev => prev.filter((_, i) => i !== index));
  };

  // Rechtstreeks aanpassen van een bestaand moeilijk woord (spelling, uitleg, emoji, voorbeeldzin).
  const handleUpdateDifficultWord = (index: number, patch: Partial<DifficultWord>) => {
    setEditorDiffWords(prev => prev.map((w, i) => {
      if (i !== index) return w;
      const nieuw = { ...w, ...patch };
      // Lettergreepverdeling alleen houden als ze nog bij het woord past (anders berekent de app ze zelf).
      if (patch.word !== undefined && nieuw.syllableSplit) {
        const letters = (t: string) => t.toLowerCase().replace(/[^a-zà-ÿ]/gi, '');
        if (letters(nieuw.syllableSplit) !== letters(nieuw.word)) nieuw.syllableSplit = undefined;
      }
      return nieuw;
    }));
  };

  // Rechtstreeks aanpassen van bestaande vragen (tekst, antwoorden, juist antwoord, uitleg, volgorde).
  const handleUpdateQuestion = (id: string, patch: Partial<Question>) => {
    setEditorQuestions(prev => prev.map(q => q.id === id ? { ...q, ...patch } : q));
  };
  const handleUpdateOption = (id: string, oIdx: number, waarde: string) => {
    setEditorQuestions(prev => prev.map(q => q.id === id ? { ...q, options: q.options.map((o, i) => i === oIdx ? waarde : o) } : q));
  };
  // Een antwoordoptie verwijderen (nooit het juiste antwoord, en er blijven minstens 2 opties over).
  const handleRemoveOption = (id: string, oIdx: number) => {
    setEditorQuestions(prev => prev.map(q => {
      if (q.id !== id || q.options.length <= 2 || oIdx === q.correctIndex) return q;
      return { ...q, options: q.options.filter((_, i) => i !== oIdx), correctIndex: oIdx < q.correctIndex ? q.correctIndex - 1 : q.correctIndex };
    }));
  };
  const handleMoveQuestion = (id: string, richting: -1 | 1) => {
    setEditorQuestions(prev => {
      const i = prev.findIndex(q => q.id === id);
      const j = i + richting;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const kopie = [...prev];
      [kopie[i], kopie[j]] = [kopie[j], kopie[i]];
      return kopie;
    });
  };
  // Zet het juiste antwoord op een gekozen plaats en schud de overige antwoorden.
  const mengAntwoorden = (q: Question, doelPlaats?: number): Question => {
    const n = q.options.length;
    if (n < 2) return q;
    const juist = q.options[q.correctIndex];
    const anderen = q.options.filter((_, i) => i !== q.correctIndex);
    for (let i = anderen.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [anderen[i], anderen[j]] = [anderen[j], anderen[i]];
    }
    const plaats = doelPlaats ?? Math.floor(Math.random() * n);
    const opties = [...anderen];
    opties.splice(plaats, 0, juist);
    return { ...q, options: opties, correctIndex: plaats };
  };
  const handleMixQuestion = (id: string) => {
    setEditorQuestions(prev => prev.map(q => q.id === id ? mengAntwoorden(q) : q));
  };
  // Alle vragen: het juiste antwoord evenwichtig over de plaatsen verdelen, in willekeurige volgorde.
  const handleMixAllQuestions = () => {
    setEditorQuestions(prev => {
      const plaatsen = prev.map((q, i) => i % Math.max(2, q.options.length));
      for (let i = plaatsen.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [plaatsen[i], plaatsen[j]] = [plaatsen[j], plaatsen[i]];
      }
      return prev.map((q, i) => mengAntwoorden(q, Math.min(plaatsen[i], q.options.length - 1)));
    });
  };

  // Manual question form + handlers
  const [newQuestion, setNewQuestion] = useState({
    question: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    explanation: ''
  });

  const handleAddQuestion = () => {
    if (!newQuestion.question.trim() || newQuestion.options.some(o => !o.trim())) return;
    setEditorQuestions(prev => [...prev, {
      id: `q-${Date.now()}`,
      question: newQuestion.question.trim(),
      options: newQuestion.options.map(o => o.trim()),
      correctIndex: newQuestion.correctIndex,
      explanation: newQuestion.explanation.trim(),
      type: 'comprehension'
    }]);
    setNewQuestion({ question: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' });
  };

  const handleRemoveQuestion = (id: string) => {
    setEditorQuestions(prev => prev.filter(q => q.id !== id));
  };

  // Bulk-add manual questions, pasted as text blocks separated by a blank line:
  //   Vraag: <question text>
  //   A) optie
  //   *B) juiste optie (marker "*" voor het juiste antwoord)
  //   C) optie
  //   D) optie
  //   Uitleg: <optional explanation>
  const [bulkQuestionsText, setBulkQuestionsText] = useState('');

  // --- Results tab state & logic ---
  const [resultsSearch, setResultsSearch] = useState('');
  const [resultsKlasFilter, setResultsKlasFilter] = useState('');
  const [resultsLevelFilter, setResultsLevelFilter] = useState('');
  const [showArchivedResults, setShowArchivedResults] = useState(false);
  const [expandedStudents, setExpandedStudents] = useState<Set<string>>(new Set());
  const [confirmDeleteResultId, setConfirmDeleteResultId] = useState<string | null>(null);

  const availableKlasOptions = Array.from(
    new Set(results.map(r => r.studentKlas).filter(Boolean))
  ) as string[];

  const filteredResults = results.filter(r => {
    if (!showArchivedResults && r.archived) return false;
    if (showArchivedResults && !r.archived) return false;
    if (resultsKlasFilter && r.studentKlas !== resultsKlasFilter) return false;
    if (resultsLevelFilter && r.level !== resultsLevelFilter) return false;
    if (resultsSearch.trim()) {
      const q = resultsSearch.trim().toLowerCase();
      if (!r.studentName.toLowerCase().includes(q) && !r.storyTitle.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // Group by student name
  const resultsByStudent = filteredResults.reduce((acc, r) => {
    if (!acc[r.studentName]) acc[r.studentName] = [];
    acc[r.studentName].push(r);
    return acc;
  }, {} as Record<string, StudentResult[]>);

  const studentNames = Object.keys(resultsByStudent).sort((a, b) => a.localeCompare(b));

  const toggleStudentExpanded = (name: string) => {
    setExpandedStudents(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  };

  const handleExportResultsCSV = () => {
    const headers = ['Leerling', 'Klas', 'Tekst', 'Niveau', 'Datum', 'Score (%)', 'WPM', 'Juiste antwoorden', 'Totaal vragen'];
    const rows = filteredResults.map(r => [
      r.studentName,
      r.studentKlas || '',
      r.storyTitle,
      r.level,
      r.date,
      String(r.score),
      String(r.wpm),
      String(r.correctAnswersCount),
      String(r.totalQuestions)
    ]);
    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `niveaulezer-resultaten-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmDeleteResult = (resultId: string) => {
    onDeleteResult(resultId);
    setConfirmDeleteResultId(null);
  };

  const [bulkQuestionsMessage, setBulkQuestionsMessage] = useState<string | null>(null);

  const handleBulkAddQuestions = () => {
    const blocks = bulkQuestionsText.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
    const parsed: Question[] = [];
    let skipped = 0;

    blocks.forEach(block => {
      const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
      let questionText = '';
      const options: string[] = [];
      let correctIndex = -1;
      let explanation = '';

      lines.forEach(line => {
        const optionMatch = line.match(/^\*?\s*[A-Da-d][\).]\s*(.+)$/);
        if (/^vraag\s*:/i.test(line)) {
          questionText = line.slice(line.indexOf(':') + 1).trim();
        } else if (/^uitleg\s*:/i.test(line)) {
          explanation = line.slice(line.indexOf(':') + 1).trim();
        } else if (optionMatch) {
          const isCorrect = line.trim().startsWith('*');
          options.push(optionMatch[1].trim());
          if (isCorrect) correctIndex = options.length - 1;
        } else if (!questionText) {
          questionText = line;
        }
      });

      if (!questionText || options.length < 2 || correctIndex === -1) {
        skipped++;
        return;
      }

      parsed.push({
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        question: questionText,
        options,
        correctIndex,
        explanation: explanation || 'Controleer het antwoord in de tekst.',
        type: 'comprehension'
      });
    });

    if (parsed.length === 0) {
      setBulkQuestionsMessage('Geen geldige vragen herkend. Controleer het formaat hieronder.');
      return;
    }

    setEditorQuestions(prev => [...prev, ...parsed]);
    setBulkQuestionsMessage(
      `${parsed.length} vra(a)g(en) toegevoegd.${skipped > 0 ? ` ${skipped} blok(ken) overgeslagen (verkeerd formaat of geen * bij het juiste antwoord).` : ''}`
    );
    setBulkQuestionsText('');
  };

  const handleSaveSettings = () => {
    onUpdateTeacherSettings({
      teacherName,
      teacherEmail,
      schoolName,
      className
    });
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2500);
  };

  const handleExportJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(stories, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", "niveaulezen-verhalen-bibliotheek.json");
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleImportJSONFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileReader = new FileReader();
    if (e.target.files && e.target.files[0]) {
      fileReader.readAsText(e.target.files[0], "UTF-8");
      fileReader.onload = async (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          if (Array.isArray(parsed)) {
            onImportLibrary(parsed);
            const r = onBevestigBewaard ? await onBevestigBewaard() : { ok: true };
            alert(r.ok ? `${parsed.length} teksten geïmporteerd en door de server bevestigd bewaard!` : `Let op: de ${parsed.length} teksten zijn NIET op de server bewaard.\n\n${r.fout || ''}`);
          }
        } catch (err) {
          alert('Ongeldig JSON bestand.');
        }
      };
    }
    e.target.value = '';
  };

  // Merge-import: adds only stories from the JSON file that aren't already
  // present (matched by id), instead of replacing the whole library. Used to
  // combine libraries from two devices that both gained unique content.
  const handleMergeImportJSONFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileReader = new FileReader();
    if (e.target.files && e.target.files[0]) {
      fileReader.readAsText(e.target.files[0], "UTF-8");
      fileReader.onload = async (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          if (Array.isArray(parsed)) {
            const existingIds = new Set(stories.map(s => s.id));
            const newOnes: Story[] = parsed.filter((s: Story) => s && s.id && !existingIds.has(s.id));
            newOnes.forEach(s => onSaveStory(s));
            const r = onBevestigBewaard ? await onBevestigBewaard() : { ok: true };
            alert(r.ok ? `${newOnes.length} nieuwe tekst(en) toegevoegd en door de server bevestigd bewaard (${parsed.length - newOnes.length} bestonden al en zijn overgeslagen). Je huidige teksten zijn niet aangeraakt.` : `Let op: de ${newOnes.length} nieuwe tekst(en) zijn NIET op de server bewaard.\n\n${r.fout || ''}`);
          }
        } catch (err) {
          alert('Ongeldig JSON bestand.');
        }
      };
    }
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4 py-8">
      <div className="relative w-full max-w-5xl bg-white rounded-3xl shadow-2xl border-4 border-amber-300 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Modal Top Header */}
        <div className="p-6 bg-amber-500 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center text-xl">
              👨‍🏫
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black font-lexend">
                Leerkrachten & Beheer Studio
              </h2>
              <p className="text-xs text-amber-100 font-medium">
                Nieuwe teksten toevoegen, Hot Potatoes importeren en leerlingen opvolgen
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-white/80 hover:text-white hover:bg-white/20 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Studio Navigation Tabs */}
        <div className="flex items-center gap-2 p-3 bg-stone-100 border-b border-stone-200 overflow-x-auto text-xs sm:text-sm font-bold font-lexend shrink-0">
          <button
            onClick={() => setActiveTab('import')}
            className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'import' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <LinkIcon className="w-4 h-4 text-amber-600" />
            Hot Potatoes Importer
          </button>

          <button
            onClick={() => setActiveTab('plakken')}
            className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'plakken' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Upload className="w-4 h-4 text-amber-600" />
            Tekst plakken
          </button>
          <button
            onClick={() => setActiveTab('generator')}
            className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'generator' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-600" />
            AI Verhalenmaker
          </button>

          <button
            onClick={() => setActiveTab('editor')}
            className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'editor' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Plus className="w-4 h-4 text-amber-600" />
            Teksteditor
          </button>

          <button
            onClick={() => setActiveTab('results')}
            className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'results' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Users className="w-4 h-4 text-amber-600" />
            Leesresultaten ({results.length})
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`px-4 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'settings' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Settings className="w-4 h-4 text-amber-600" />
            Instellingen
          </button>
        </div>

        {/* Tab Contents */}
        <div className="p-6 overflow-y-auto flex-1 bg-stone-50/40">
          
          {/* TAB 1: HOT POTATOES IMPORTER */}
          {activeTab === 'import' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-xs">
                <h3 className="text-lg font-bold text-stone-900 font-lexend flex items-center gap-2 mb-2">
                  <LinkIcon className="w-5 h-5 text-amber-600" />
                  Importeer Hot Potatoes Oefeningen
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed mb-4">
                  Plak een link naar jouw klaswebsite (bijv. van <em>smijneigenleerkrachtta</em>) of plak rechtstreeks de tekst of broncode van een Hot Potatoes oefening. Het systeem haalt de leestekst eruit, berekent het AVI-niveau en zet de meerkeuzevragen klaar!
                </p>

                {importError && (
                  <div className="p-3 mb-4 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {importError}
                  </div>
                )}

                {importSuccess && (
                  <div className="p-3 mb-4 bg-emerald-50 text-emerald-800 text-xs rounded-xl border border-emerald-200 flex items-center gap-2 font-bold">
                    <CheckCircle className="w-4 h-4 shrink-0" />
                    {importSuccess}
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Link naar oefening (Google Sites / Klaswebsite)
                    </label>
                    <input
                      type="url"
                      placeholder="https://sites.google.com/view/smijneigenleerkrachtta/taal/niveaulezen/..."
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                      className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm outline-hidden focus:ring-2 focus:ring-amber-500 font-mono"
                    />
                  </div>

                  <div className="text-center text-xs font-bold text-stone-400">OF</div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Plak leestekst of Hot Potatoes HTML / broncode
                    </label>
                    <textarea
                      rows={6}
                      placeholder="Plak hier de leestekst, vragen en antwoorden van de oefening..."
                      value={importRawText}
                      onChange={(e) => setImportRawText(e.target.value)}
                      className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm outline-hidden focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={handleImportHotPotatoes}
                      disabled={isImporting}
                      className="px-6 py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-2xl shadow-md transition-all active:scale-95 text-sm font-lexend flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isImporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>{isImporting ? 'Verwerken met AI...' : 'Verwerk & Importeer Oefening'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Bulk import: multiple files at once */}
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-xs">
                <h3 className="text-lg font-bold text-stone-900 font-lexend flex items-center gap-2 mb-2">
                  <Upload className="w-5 h-5 text-amber-600" />
                  Bulk-import: meerdere teksten tegelijk
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed mb-4">
                  Kies meerdere .htm/.html/.txt bestanden tegelijk (bv. al je resterende Hot Potatoes-oefeningen). De AI verwerkt ze één voor één; je krijgt daarna een overzicht om te controleren voor je alles bewaart.
                </p>

                <button
                  type="button"
                  onClick={() => bulkFileInputRef.current?.click()}
                  className="px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold rounded-xl cursor-pointer"
                >
                  + Bestanden kiezen
                </button>
                <input
                  ref={bulkFileInputRef}
                  type="file"
                  multiple
                  accept=".htm,.html,.txt"
                  onChange={handleBulkFilesSelected}
                  className="hidden"
                />

                {bulkItems.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {bulkItems.map(item => (
                      <div key={item.id} className="flex items-center gap-3 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5">
                        {item.status === 'done' && (
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={() => handleToggleBulkItemSelected(item.id)}
                            className="w-4 h-4 shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          {item.status === 'done' && item.story ? (
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-stone-900 truncate">{item.story.title}</span>
                              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800">{item.story.level}</span>
                              {item.usedFallback && (
                                <span className="text-[10px] text-stone-500 italic">basisimport, controleer vragen</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-stone-600 truncate block">{item.fileName}</span>
                          )}
                        </div>
                        <div className="shrink-0 text-xs">
                          {item.status === 'pending' && <span className="text-stone-400">Wacht...</span>}
                          {item.status === 'processing' && (
                            <span className="text-amber-600 flex items-center gap-1">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Bezig...
                            </span>
                          )}
                          {item.status === 'done' && <CheckCircle className="w-4 h-4 text-green-600" />}
                        </div>
                        <button
                          onClick={() => handleRemoveBulkItem(item.id)}
                          className="text-stone-400 hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {bulkItems.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-4">
                    <button
                      onClick={handleProcessBulkImport}
                      disabled={isBulkProcessing || !bulkItems.some(i => i.status === 'pending')}
                      className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                    >
                      {isBulkProcessing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {isBulkProcessing ? 'Bezig met verwerken...' : 'Verwerk alles met AI'}
                    </button>
                    <button
                      onClick={handleSaveAllBulkItems}
                      disabled={!bulkItems.some(i => i.status === 'done' && i.selected)}
                      className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Sla geselecteerde teksten op in bibliotheek
                    </button>
                  </div>
                )}
              </div>

              {/* Preloaded links info */}
              <div className="bg-amber-50/60 p-5 rounded-3xl border border-amber-200/80">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 mb-2 font-lexend">
                  Reeds geïnstalleerde reeksen in deze app:
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-stone-700">
                  <div className="p-2 bg-white rounded-xl border border-amber-200">✅ TK02-01: De plank in het tuinhuis (M4)</div>
                  <div className="p-2 bg-white rounded-xl border border-amber-200">✅ TK02-10: De schreeuw van de slang (E4)</div>
                  <div className="p-2 bg-white rounded-xl border border-amber-200">✅ TK03-01: De rookwolk boven de haven (M5)</div>
                  <div className="p-2 bg-white rounded-xl border border-amber-200">✅ TK03-10: Koning Kwibus (E5)</div>
                  <div className="p-2 bg-white rounded-xl border border-amber-200">✅ TK04-01: De sportdag die bijna misliep (M6)</div>
                  <div className="p-2 bg-white rounded-xl border border-amber-200">✅ TK04-03: Het buitengewone recept (E6)</div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AI STORY GENERATOR */}
          {activeTab === 'plakken' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-xs">
                <h3 className="text-lg font-bold text-stone-900 font-lexend flex items-center gap-2 mb-2">
                  <Upload className="w-5 h-5 text-amber-600" />
                  Plak een aangeleverde tekst
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed mb-4">
                  Plak hier alles wat een collega (of jijzelf) aanleverde: titel, tekst, moeilijke woorden en vragen, ook als het niet helemaal volgens het format is. De leestekst blijft <strong>letterlijk ongewijzigd</strong>. De app haalt de onderdelen eruit, vult aan wat ontbreekt (woorden, vragen) en zet alles in een <strong>concept</strong>. Daarna zie je een controlelijst van wat je nog moet nakijken.
                </p>
                {plakFout && (
                  <div className="p-3 mb-4 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">{plakFout}</div>
                )}
                <textarea
                  rows={14}
                  value={plakTekst}
                  onChange={(e) => setPlakTekst(e.target.value)}
                  placeholder={'Titel\n\nDe tekst, in alinea\'s...\n\nEnkele moeilijke woorden\nwoord: uitleg | voorbeeldzin\n\nVraag: ...\nA) ...\n*B) ...\nC) ...\nD) ...'}
                  className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm outline-hidden focus:ring-2 focus:ring-amber-500 font-mono"
                />
                <div className="flex flex-wrap items-end justify-between gap-4 mt-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Niveau (optioneel)
                    </label>
                    <select
                      value={plakLevel}
                      onChange={(e) => setPlakLevel(e.target.value as AviLevel | '')}
                      className="p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold"
                    >
                      <option value="">Laat de app het berekenen</option>
                      {aviLevels.map(lvl => <option key={lvl} value={lvl}>{lvl}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={handlePlakVerwerk}
                    disabled={plakBezig || plakTekst.trim().length < 40}
                    className="px-8 py-3.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-2xl shadow-lg transition-all active:scale-95 text-sm font-lexend flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {plakBezig ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{plakBezig ? (plakStatus || 'Bezig met verwerken...') : 'Verwerk tot concept'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'generator' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-xs">
                <h3 className="text-lg font-bold text-stone-900 font-lexend flex items-center gap-2 mb-2">
                  <Sparkles className="w-5 h-5 text-amber-600" />
                  Genereer een Nieuw Verhaal op Maat
                </h3>
                <p className="text-xs text-stone-600 mb-6">
                  Selecteer het gewenste AVI-niveau en een thema. De AI maakt complete verhaaltjes met moeilijke woorden (met uitleg) en meerkeuzevragen. Alles komt als <strong>concept</strong> in je bibliotheek: leerlingen zien het pas na jouw goedkeuring.
                </p>

                {genError && (
                  <div className="p-3 mb-4 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
                    {genError}
                  </div>
                )}

                <div className="space-y-5">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-2">
                      Kies het AVI-leesniveau
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {aviLevels.map(lvl => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setGenLevel(lvl)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold font-lexend transition-all cursor-pointer ${
                            genLevel === lvl
                              ? 'bg-amber-500 text-white shadow-xs'
                              : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Thema
                    </label>
                    <input
                      type="text"
                      value={genTheme}
                      onChange={(e) => setGenTheme(e.target.value)}
                      placeholder="bijv. Dieren in het bos, Ruimtevaart, Ridders, Schoolreisje..."
                      className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm outline-hidden focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Extra wensen of specifieke woorden (optioneel)
                    </label>
                    <textarea
                      rows={2}
                      value={genExtraPrompt}
                      onChange={(e) => setGenExtraPrompt(e.target.value)}
                      placeholder="bijv. Laat de hoofdrolspeler Milan heten en gebruik het woord 'telescoop'..."
                      className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm outline-hidden focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-2">
                      Aantal teksten in één keer
                    </label>
                    <div className="flex gap-2">
                      {[1, 2, 3].map(n => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setGenCount(n)}
                          className={`px-4 py-1.5 rounded-xl text-xs font-bold font-lexend cursor-pointer ${genCount === n ? 'bg-amber-500 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-stone-500 mt-1">De gratis AI heeft een dagelijkse limiet. Meerdere teksten in één aanvraag zijn zuiniger dan na elkaar.</p>
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={handleGenerateStory}
                      disabled={isGenerating}
                      className="px-8 py-3.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-2xl shadow-lg transition-all active:scale-95 text-sm font-lexend flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>{isGenerating ? (genStatus || 'Verhalen worden geschreven...') : (genCount > 1 ? `Schrijf ${genCount} concepten met AI` : 'Schrijf concept met AI')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'generator' && (genMelding || genResultaat.length > 0) && (
            <div className="max-w-3xl mx-auto mt-6 space-y-3">
              {genMelding && (
                <p className={`text-xs font-bold rounded-xl px-3 py-2 ${genMelding.startsWith('Let op') ? 'text-red-700 bg-red-50 border border-red-200' : 'text-emerald-800 bg-emerald-50 border border-emerald-200'}`}>{genMelding}</p>
              )}
              {genResultaat.map(g => (
                <div key={g.story.id} className="bg-white border border-stone-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                  <div className="text-xs text-stone-700">
                    <strong className="text-sm">{g.story.title}</strong>
                    <span className="block">Code {g.story.code} · gekozen niveau {g.story.level} · berekend niveau {g.gemeten}
                      {g.niveauVerschil >= 3 ? ' (ver uit elkaar, nakijken)' : ''}{g.bijgestuurd ? ' · eenmaal bijgestuurd' : ''}</span>
                  </div>
                  <button type="button" onClick={() => openInEditor(g.story)} className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold rounded-xl cursor-pointer whitespace-nowrap">
                    Nakijken
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: MANUAL STORY EDITOR */}
          {activeTab === 'editor' && (
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-xs">
                
                <div className="flex items-center justify-between gap-4 mb-6 pb-4 border-b border-stone-100">
                  <h3 className="text-lg font-bold text-stone-900 font-lexend flex items-center gap-2">
                    <Edit3 className="w-5 h-5 text-amber-600" />
                    {editingStory ? `Bewerk: ${editingStory.title}` : 'Nieuwe Leestekst Toevoegen'}
                  </h3>

                  {/* Live Readability Metric */}
                  <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-2xl">
                    <span className="text-xs text-amber-800 font-medium">Geschat niveau:</span>
                    <span className="px-2 py-0.5 bg-amber-500 text-white font-black rounded-lg text-xs font-lexend">
                      {liveMetrics.level}
                    </span>
                    <span className="text-[11px] text-amber-800">({liveMetrics.bereik[0]} tot {liveMetrics.bereik[1]})</span>
                  </div>
                </div>

                {/* Existing story picker: load any story from the library into the editor */}
                <div className="mb-6 pb-6 border-b border-stone-100">
                  <label className="block text-xs font-bold text-stone-600 mb-2 font-lexend">
                    Bestaande tekst bewerken (bv. geïmporteerd of AI-gegenereerd)
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={editingStory?.id || ''}
                      onChange={(e) => {
                        const chosen = stories.find(s => s.id === e.target.value);
                        if (chosen) openInEditor(chosen);
                      }}
                      className="flex-1 p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm outline-hidden focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    >
                      <option value="">— Kies een tekst uit je bibliotheek —</option>
                      {[...stories]
                        .sort((a, b) => a.title.localeCompare(b.title))
                        .map(s => (
                          <option key={s.id} value={s.id}>
                            {s.status === 'concept' ? '🟡 CONCEPT · ' : ''}{s.title} ({s.level}{s.code ? ` · ${s.code}` : ''})
                          </option>
                        ))}
                    </select>
                    {editingStory && (
                      <button
                        type="button"
                        onClick={() => openInEditor()}
                        className="px-3 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        + Nieuwe tekst starten
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Code / Kenmerk
                    </label>
                    <input
                      type="text"
                      value={editorCode}
                      onChange={(e) => setEditorCode(e.target.value)}
                      placeholder={`automatisch, bv. ${volgendeCode(editorLevel, stories)}`}
                      className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-mono"
                    />
                    {(() => {
                      const andere = editorCode.trim() && editorCode.trim().toUpperCase() !== (editingStory?.code || '').trim().toUpperCase()
                        ? tekstMetCode(editorCode, stories, editingStory?.id) : undefined;
                      if (andere) return <p className="text-[11px] font-bold text-red-600 mt-1">Deze code hoort al bij "{andere.title}". Kies een andere of laat leeg.</p>;
                      const oudDubbel = editingStory && tekstMetCode(editingStory.code, stories, editingStory.id);
                      if (oudDubbel) return <p className="text-[11px] font-bold text-amber-700 mt-1">Let op: deze code staat ook bij "{oudDubbel.title}". Zie Instellingen &gt; Codes opruimen.</p>;
                      return <p className="text-[11px] text-stone-500 mt-1">Leeg laten = automatisch een unieke code.</p>;
                    })()}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Titel van de tekst
                    </label>
                    <input
                      type="text"
                      value={editorTitle}
                      onChange={(e) => setEditorTitle(e.target.value)}
                      placeholder="bijv. De plank in het tuinhuis"
                      className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      AVI Niveau
                    </label>
                    <select
                      value={editorLevel}
                      onChange={(e) => setEditorLevel(e.target.value as AviLevel)}
                      className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold"
                    >
                      {aviLevels.map(lvl => (
                        <option key={lvl} value={lvl}>{lvl}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Omslagfoto (optioneel)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={editorImage}
                        onChange={(e) => setEditorImage(e.target.value)}
                        placeholder="https:// (of upload hiernaast)"
                        className="flex-1 p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => coverImageFileInputRef.current?.click()}
                        disabled={isUploadingImage}
                        className="px-3 py-2.5 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-700 text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                      >
                        📤 Upload
                      </button>
                      <input
                        ref={coverImageFileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleCoverImageFileSelected}
                        className="hidden"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Thema-labels (optioneel)
                    </label>
                    <input
                      type="text"
                      list="thema-labels-lijst"
                      value={editorCategory}
                      onChange={(e) => setEditorCategory(e.target.value)}
                      placeholder="bv. Dieren, Nacht (gescheiden door komma)"
                      className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm"
                    />
                    <datalist id="thema-labels-lijst">
                      {bestaandeLabels(stories).map(l => <option key={l} value={l} />)}
                    </datalist>
                    <p className="text-[11px] text-stone-500 mt-1">Mag leeg blijven. Leerlingen zien maximaal het eerste label op de kaart.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Tekstsoort (optioneel)
                    </label>
                    <select
                      value={editorTekstsoort}
                      onChange={(e) => setEditorTekstsoort(e.target.value)}
                      className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm"
                    >
                      <option value="">(niet ingevuld)</option>
                      {['Verhaal', 'Informatief', 'Brief of mail', 'Instructie', 'Dialoog', 'Gedicht', 'Mop of raadsel'].map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <p className="text-[11px] text-stone-500 mt-1">Leerlingen zien dit nog niet. Het ligt klaar voor later.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Zichtbaarheid
                    </label>
                    <label className="flex items-start gap-2 p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editorConcept}
                        onChange={(e) => setEditorConcept(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>Concept</strong>: nog niet tonen aan leerlingen
                        <span className="block text-[11px] text-stone-500">Haal het vinkje weg en bewaar om de tekst goed te keuren.</span>
                      </span>
                    </label>
                  </div>
                </div>

                {imageUploadError && (
                  <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mb-4">
                    {imageUploadError}
                  </p>
                )}

                {/* Content */}
                <div className="mb-6">
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Leestekst ({liveMetrics.wordCount} woorden)</span>
                    <span className="text-[11px] text-stone-500 font-normal">
                      Gem. zinslengte: {liveMetrics.avgSentenceLength} woorden
                    </span>
                  </label>
                  <textarea
                    ref={contentTextareaRef}
                    rows={8}
                    value={editorContent}
                    onChange={(e) => setEditorContent(e.target.value)}
                    placeholder="Typ hier de leestekst..."
                    className="w-full p-4 bg-stone-50 border border-stone-200 rounded-2xl text-sm leading-relaxed outline-hidden focus:ring-2 focus:ring-amber-500"
                  />
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={handleInsertImageInText}
                      disabled={isUploadingImage}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-amber-50 disabled:opacity-60 border border-amber-200 text-amber-800 text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {isUploadingImage ? '⏳ Bezig met uploaden...' : '🖼️ Afbeelding uploaden op cursorpositie'}
                    </button>
                    <span className="text-[11px] text-stone-400">Plaatst een nieuwe alinea met een afbeelding tussen de tekst.</span>
                    <input
                      ref={imageFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileSelected}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* Niveau-hulp */}
                {editorContent.trim().length > 30 && (() => {
                  const h = maakNiveauHulp(editorContent, editorLevel, bibliotheekMetingen, editingStory?.id);
                  return (
                    <details className="mb-6 rounded-2xl border border-amber-200 bg-amber-50/50 px-4 py-3 text-xs text-stone-800">
                      <summary className="cursor-pointer font-bold font-lexend">
                        📏 Niveau-hulp: schatting {h.schatting.level} (waarschijnlijk {h.schatting.bereik[0]} tot {h.schatting.bereik[1]})
                      </summary>
                      <div className="mt-3 space-y-2">
                        <p>{h.advies}</p>
                        <p className="text-stone-600">
                          Deze tekst: gemiddeld <strong>{h.schatting.avgSentenceLength}</strong> woorden per zin, <strong>{h.schatting.gemLettergrepen}</strong> lettergrepen per woord, <strong>{h.langeWoorden}%</strong> woorden met 3 of meer lettergrepen.
                          {h.typisch && (<> Je andere {editorLevel}-teksten ({h.typisch.aantal}): <strong>{h.typisch.zinslengte}</strong> woorden per zin, <strong>{h.typisch.lettergrepen}</strong> lettergrepen, <strong>{h.typisch.langeWoorden}%</strong> lange woorden.</>)}
                        </p>
                        {h.langsteZinnen.length > 0 && (
                          <div>
                            <p className="font-bold">Lange zinnen (kort ze in als de tekst te moeilijk is):</p>
                            <ul className="list-disc pl-5 space-y-0.5">
                              {h.langsteZinnen.map((z, i) => <li key={i}>({z.woorden} woorden) {z.tekst.length > 140 ? z.tekst.slice(0, 140) + '…' : z.tekst}</li>)}
                            </ul>
                          </div>
                        )}
                        {h.lastigeWoorden.length > 0 && (
                          <p><span className="font-bold">Woorden met 4 of meer lettergrepen:</span> {h.lastigeWoorden.join(', ')}</p>
                        )}
                        {(() => {
                          const c = citoVergelijking(h.schatting.readabilityScore, editorLevel);
                          return (
                            <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-2">
                              <p>
                                <span className="font-bold">Vergelijking met de officiële Cito AVI-teksten:</span> deze tekst lijkt qua zinslengte en woordlengte op <strong>{c.niveau}</strong> (waarschijnlijk {c.bereik[0]} tot {c.bereik[1]}).
                                {c.verschil >= 1 && <> Dat is {c.verschil} {c.verschil === 1 ? 'stap' : 'stappen'} hoger dan je gekozen niveau ({editorLevel}).</>}
                                {c.verschil <= -1 && <> Dat is {-c.verschil} {c.verschil === -1 ? 'stap' : 'stappen'} lager dan je gekozen niveau ({editorLevel}).</>}
                                {c.verschil === 0 && <> Dat komt overeen met je gekozen niveau.</>}
                              </p>
                              {c.referentie && (
                                <p className="text-stone-600 mt-1">
                                  Cito-teksten van {c.niveau}: gemiddeld {c.referentie.zinslengte} woorden per zin, {c.referentie.lettergrepen} lettergrepen per woord, ongeveer {c.referentie.woorden} woorden lang. Beheersing: minstens {c.referentie.wpm} woorden per minuut.
                                </p>
                              )}
                              {Math.abs(c.verschil) >= 3 && (
                                <p className="text-amber-800 mt-1">⚠️ Zo'n groot verschil is meestal niet te geloven. Een opsomming of lijst zonder leestekens telt als één lange zin, en lange maar gemakkelijke woorden (bijvoorbeeld samenstellingen) tellen mee als moeilijk. Kijk zelf naar de lange zinnen en de woorden hierboven.</p>
                              )}
                              <p className="text-[11px] text-stone-500 mt-1">Enkel ter info: het verandert je niveau niet. Zinslengte en woordlengte zeggen niet alles (ook het soort woorden telt), zeker bij de lage niveaus.</p>
                            </div>
                          );
                        })()}
                        {h.lijktOp.length > 0 && (
                          <p><span className="font-bold">Lijkt het meest op:</span> {h.lijktOp.map(l => `${l.title} (${l.level})`).join(' · ')}</p>
                        )}
                        <p className="text-[11px] text-stone-500">Het niveau is een schatting, gekalibreerd op {h.schatting.confidence}% van je bibliotheek binnen één stap. Het echte niveau blijkt pas als leerlingen de tekst lezen.</p>
                      </div>
                    </details>
                  );
                })()}

                {/* Difficult words manager */}
                <div className="mb-6 p-4 bg-stone-50 rounded-2xl border border-stone-200">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800 mb-3 flex items-center gap-1.5">
                    <span>Moeilijke Woorden & Popups ({editorDiffWords.length})</span>
                  </h4>

                  <p className="text-[11px] text-stone-500 mb-2">Klik in een woord of uitleg om het rechtstreeks aan te passen. Vergeet daarna niet te bewaren.</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-4">
                    {editorDiffWords.map((dw, idx) => (
                      <div key={idx} className="bg-white p-2 rounded-xl border border-amber-300 text-xs shadow-2xs space-y-1">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={dw.emoji || ''}
                            onChange={(e) => handleUpdateDifficultWord(idx, { emoji: e.target.value })}
                            placeholder="📖"
                            title="Emoji"
                            className="w-10 p-1 text-center bg-stone-50 border border-stone-200 rounded-lg"
                          />
                          <input
                            type="text"
                            value={dw.word}
                            onChange={(e) => handleUpdateDifficultWord(idx, { word: e.target.value })}
                            title="Woord"
                            className="flex-1 min-w-0 p-1.5 font-bold text-amber-950 bg-stone-50 border border-stone-200 rounded-lg"
                          />
                          <button
                            onClick={() => handleRemoveDifficultWord(idx)}
                            title="Woord verwijderen"
                            className="text-stone-400 hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={dw.definition}
                          onChange={(e) => handleUpdateDifficultWord(idx, { definition: e.target.value })}
                          title="Uitleg"
                          placeholder="Kindvriendelijke uitleg..."
                          className="w-full p-1.5 text-stone-700 bg-stone-50 border border-stone-200 rounded-lg"
                        />
                        <input
                          type="text"
                          value={dw.example || ''}
                          onChange={(e) => handleUpdateDifficultWord(idx, { example: e.target.value || undefined })}
                          title="Voorbeeldzin (optioneel)"
                          placeholder="Voorbeeldzin (optioneel)"
                          className="w-full p-1.5 text-stone-500 bg-stone-50 border border-stone-200 rounded-lg"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      placeholder="Woord (bijv. tuinhuis)"
                      value={newWord.word}
                      onChange={(e) => setNewWord({ ...newWord, word: e.target.value })}
                      className="p-2 bg-white border border-stone-200 rounded-xl text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Kindvriendelijke uitleg..."
                      value={newWord.definition}
                      onChange={(e) => setNewWord({ ...newWord, definition: e.target.value })}
                      className="p-2 bg-white border border-stone-200 rounded-xl text-xs sm:col-span-2"
                    />
                    <button
                      onClick={handleAddDifficultWord}
                      className="px-3 py-2 bg-amber-500 text-white rounded-xl text-xs font-bold hover:bg-amber-600 transition-colors cursor-pointer"
                    >
                      + Woord toevoegen
                    </button>
                  </div>

                  {/* Bulk add difficult words */}
                  <details className="mt-4 group">
                    <summary className="text-xs font-bold text-amber-800 cursor-pointer select-none">
                      📋 Meerdere woorden tegelijk plakken
                    </summary>
                    <div className="mt-3 bg-white p-3 rounded-xl border border-dashed border-stone-300">
                      <p className="text-[11px] text-stone-500 mb-2">
                        Eén woord per regel, in dit formaat: <code className="bg-stone-100 px-1 py-0.5 rounded">woord: uitleg</code>.
                        Optioneel extra: <code className="bg-stone-100 px-1 py-0.5 rounded">woord: uitleg | voorbeeldzin | emoji</code>
                      </p>
                      <textarea
                        rows={5}
                        value={bulkWordsText}
                        onChange={(e) => setBulkWordsText(e.target.value)}
                        placeholder={'tuinhuis: een klein gebouwtje in de tuin\nverdwaasd: erg in de war, alsof je niet meer weet wat er gebeurt | Hij keek verdwaasd om zich heen. | 😵'}
                        className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-mono"
                      />
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          onClick={handleBulkAddWords}
                          className="px-3 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Alles toevoegen
                        </button>
                        {bulkWordsMessage && (
                          <span className="text-[11px] text-stone-500">{bulkWordsMessage}</span>
                        )}
                      </div>
                    </div>
                  </details>
                </div>

                {/* Questions manager */}
                <div className="mb-6 p-4 bg-stone-50 rounded-2xl border border-stone-200">
                  <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                      <span>Begripsvragen ({editorQuestions.length})</span>
                    </h4>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] text-stone-500 font-bold">
                        Aantal:
                        <input
                          type="number"
                          min={1}
                          max={15}
                          value={aiQuestionCount}
                          onChange={(e) => setAiQuestionCount(Math.max(1, Math.min(15, Number(e.target.value) || 1)))}
                          className="w-14 p-1.5 bg-white border border-stone-200 rounded-lg text-xs text-center"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerateQuestionsForText}
                        disabled={isGeneratingQuestions}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors"
                      >
                        {isGeneratingQuestions ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            Bezig met genereren...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            Genereer vragen met AI
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {genQuestionsError && (
                    <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mb-3">
                      {genQuestionsError}
                    </p>
                  )}

                  <p className="text-[11px] text-stone-500 mb-3">
                    De AI stelt vragen en antwoorden voor op basis van de leestekst hierboven - controleer en pas ze gerust aan voor je opslaat.
                  </p>

                  {editorQuestions.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <button
                        onClick={handleMixAllQuestions}
                        className="px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-xs font-bold text-stone-800 hover:bg-stone-100 cursor-pointer"
                        title="Zet het juiste antwoord bij elke vraag op een andere plaats (de antwoorden zelf blijven dezelfde)"
                      >
                        🔀 Juiste antwoorden verspreiden
                      </button>
                      <span className="text-[11px] text-stone-500">Alleen de volgorde van de antwoorden verandert, niet de inhoud. Bewaar daarna.</span>
                    </div>
                  )}
                  <p className="text-[11px] text-stone-500 mb-2">Klik in een vraag, antwoord of uitleg om het rechtstreeks aan te passen. Het bolletje links van een antwoord markeert het juiste antwoord.</p>
                  <div className="space-y-3 mb-4">
                    {editorQuestions.map((q, qIdx) => (
                      <div key={q.id} className="bg-white p-3 rounded-xl border border-stone-200">
                        <div className="flex items-start gap-2">
                          <span className="text-sm font-bold text-stone-900 pt-1.5">{qIdx + 1}.</span>
                          <textarea
                            value={q.question}
                            onChange={(e) => handleUpdateQuestion(q.id, { question: e.target.value })}
                            rows={2}
                            className="flex-1 p-1.5 text-sm font-bold text-stone-900 bg-stone-50 border border-stone-200 rounded-lg"
                          />
                          <div className="flex flex-col shrink-0">
                            <button onClick={() => handleMoveQuestion(q.id, -1)} disabled={qIdx === 0} title="Vraag naar boven" className="text-stone-400 hover:text-stone-800 disabled:opacity-30 cursor-pointer text-xs leading-none p-0.5">▲</button>
                            <button onClick={() => handleMoveQuestion(q.id, 1)} disabled={qIdx === editorQuestions.length - 1} title="Vraag naar beneden" className="text-stone-400 hover:text-stone-800 disabled:opacity-30 cursor-pointer text-xs leading-none p-0.5">▼</button>
                          </div>
                          <button
                            onClick={() => handleRemoveQuestion(q.id)}
                            title="Vraag verwijderen"
                            className="text-stone-400 hover:text-red-600 cursor-pointer shrink-0 pt-1"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2">
                          {q.options.map((opt, oIdx) => (
                            <div
                              key={oIdx}
                              className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border ${
                                oIdx === q.correctIndex
                                  ? 'bg-green-50 border-green-300'
                                  : 'bg-stone-50 border-stone-200'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`juist-${q.id}`}
                                checked={oIdx === q.correctIndex}
                                onChange={() => handleUpdateQuestion(q.id, { correctIndex: oIdx })}
                                title="Dit is het juiste antwoord"
                              />
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => handleUpdateOption(q.id, oIdx, e.target.value)}
                                className={`flex-1 min-w-0 bg-transparent text-xs outline-none ${oIdx === q.correctIndex ? 'text-green-800 font-bold' : 'text-stone-700'}`}
                              />
                              {q.options.length > 2 && oIdx !== q.correctIndex && (
                                <button
                                  onClick={() => handleRemoveOption(q.id, oIdx)}
                                  title="Dit antwoord verwijderen"
                                  className="text-stone-400 hover:text-red-600 cursor-pointer shrink-0"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <span className="text-[11px]">💡</span>
                          <input
                            type="text"
                            value={q.explanation || ''}
                            onChange={(e) => handleUpdateQuestion(q.id, { explanation: e.target.value })}
                            placeholder="Uitleg bij het juiste antwoord"
                            className="flex-1 min-w-0 p-1.5 text-[11px] text-stone-600 italic bg-stone-50 border border-stone-200 rounded-lg"
                          />
                          <button
                            onClick={() => handleMixQuestion(q.id)}
                            title="Zet het juiste antwoord van deze vraag op een willekeurige plaats"
                            className="text-[11px] font-bold text-stone-600 hover:text-stone-900 cursor-pointer shrink-0"
                          >
                            🔀 Mengen
                          </button>
                        </div>
                      </div>
                    ))}
                    {editorQuestions.length === 0 && (
                      <p className="text-xs text-stone-400 italic">Nog geen vragen. Gebruik de AI-knop hierboven, of voeg er hieronder zelf een toe.</p>
                    )}
                  </div>

                  {/* Manual question add form */}
                  <div className="bg-white p-3 rounded-xl border border-dashed border-stone-300 space-y-2">
                    <input
                      type="text"
                      placeholder="Nieuwe vraag..."
                      value={newQuestion.question}
                      onChange={(e) => setNewQuestion({ ...newQuestion, question: e.target.value })}
                      className="w-full p-2 bg-stone-50 border border-stone-200 rounded-lg text-xs"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {newQuestion.options.map((opt, oIdx) => (
                        <div key={oIdx} className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name="correctOption"
                            checked={newQuestion.correctIndex === oIdx}
                            onChange={() => setNewQuestion({ ...newQuestion, correctIndex: oIdx })}
                            title="Markeer als juist antwoord"
                          />
                          <input
                            type="text"
                            placeholder={`Optie ${oIdx + 1}${oIdx === newQuestion.correctIndex ? ' (juist)' : ''}`}
                            value={opt}
                            onChange={(e) => {
                              const opts = [...newQuestion.options];
                              opts[oIdx] = e.target.value;
                              setNewQuestion({ ...newQuestion, options: opts });
                            }}
                            className="flex-1 p-2 bg-stone-50 border border-stone-200 rounded-lg text-xs"
                          />
                        </div>
                      ))}
                    </div>
                    <input
                      type="text"
                      placeholder="Uitleg/feedback bij het juiste antwoord (optioneel)"
                      value={newQuestion.explanation}
                      onChange={(e) => setNewQuestion({ ...newQuestion, explanation: e.target.value })}
                      className="w-full p-2 bg-stone-50 border border-stone-200 rounded-lg text-xs"
                    />
                    <button
                      onClick={handleAddQuestion}
                      className="px-3 py-2 bg-stone-900 text-white rounded-xl text-xs font-bold hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      + Vraag toevoegen
                    </button>
                  </div>

                  {/* Bulk add questions */}
                  <details className="mt-4 group">
                    <summary className="text-xs font-bold text-amber-800 cursor-pointer select-none">
                      📋 Meerdere eigen vragen tegelijk plakken
                    </summary>
                    <div className="mt-3 bg-white p-3 rounded-xl border border-dashed border-stone-300">
                      <p className="text-[11px] text-stone-500 mb-2 leading-relaxed">
                        Eén vraag per blok, gescheiden door een lege regel. Zet een <code className="bg-stone-100 px-1 py-0.5 rounded">*</code> vóór het juiste antwoord. "Uitleg:" is optioneel.
                      </p>
                      <textarea
                        rows={8}
                        value={bulkQuestionsText}
                        onChange={(e) => setBulkQuestionsText(e.target.value)}
                        placeholder={'Vraag: Waar verstopte de knuffelbeer zich?\nA) Onder het bed\n*B) In de kast\nC) In de tuin\nD) Op zolder\nUitleg: In de tekst staat dat hij in de kast lag.\n\nVraag: Hoe voelde het meisje zich toen ze de beer vond?\nA) Boos\n*B) Blij\nC) Bang\nD) Verdrietig'}
                        className="w-full p-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-mono"
                      />
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          onClick={handleBulkAddQuestions}
                          className="px-3 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Alles toevoegen
                        </button>
                        {bulkQuestionsMessage && (
                          <span className="text-[11px] text-stone-500">{bulkQuestionsMessage}</span>
                        )}
                      </div>
                    </div>
                  </details>
                </div>

                {/* Controlelijst voor je goedkeurt */}
                {editorContent.trim() && (() => {
                  const punten = controleerTekst({ title: editorTitle, content: editorContent, level: editorLevel, difficultWords: editorDiffWords, questions: editorQuestions, image: editorImage.trim() || undefined });
                  const alles = [...aiOpmerkingen.map(t => ({ ernst: 'let-op' as const, tekst: t })), ...punten];
                  return (
                    <div className={`mb-6 rounded-2xl border px-4 py-3 text-xs ${alles.length === 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-stone-800'}`}>
                      <p className="font-bold font-lexend mb-1">
                        {alles.length === 0 ? '✅ Controle: alles lijkt in orde' : `📝 Controle voor je goedkeurt (${alles.length})`}
                      </p>
                      {alles.length > 0 && (
                        <ul className="space-y-1">
                          {alles.map((p, i) => (
                            <li key={i} className={p.ernst === 'fout' ? 'text-red-700 font-bold' : ''}>{p.ernst === 'fout' ? '⛔ ' : '• '}{p.tekst}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}

                {/* Save button */}
                <div className="flex justify-between items-center pt-4 border-t border-stone-100">
                  {editingStory && (
                    <button
                      onClick={() => {
                        if (confirm('Weet je zeker dat je deze tekst wilt verwijderen?')) {
                          onDeleteStory(editingStory.id);
                          openInEditor();
                        }
                      }}
                      className="px-4 py-2.5 text-red-600 hover:bg-red-50 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      Verwijder tekst
                    </button>
                  )}

                  <button
                    onClick={handleSaveEditorStory}
                    className="ml-auto px-8 py-3 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-2xl shadow-md transition-all active:scale-95 text-sm font-lexend flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Tekst opslaan in bibliotheek</span>
                  </button>
                </div>

              </div>
            </div>
          )}

          {/* TAB 4: STUDENT RESULTS LOG */}
          {activeTab === 'results' && (
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                <h3 className="text-lg font-bold text-stone-900 font-lexend">
                  Overzicht Leesresultaten van de Klas
                </h3>
                <span className="text-xs text-stone-500 font-mono">
                  {filteredResults.length} van {results.length} leesbeurten
                </span>
              </div>

              {/* Search & filters */}
              <div className="bg-white p-4 rounded-2xl border border-stone-200 flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={resultsSearch}
                    onChange={(e) => setResultsSearch(e.target.value)}
                    placeholder="Zoek leerling of tekst..."
                    className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs"
                  />
                </div>

                {availableKlasOptions.length > 0 && (
                  <select
                    value={resultsKlasFilter}
                    onChange={(e) => setResultsKlasFilter(e.target.value)}
                    className="p-2 bg-stone-50 border border-stone-200 rounded-xl text-xs cursor-pointer"
                  >
                    <option value="">Alle klassen</option>
                    {availableKlasOptions.map(k => <option key={k} value={k}>{k}</option>)}
                  </select>
                )}

                <select
                  value={resultsLevelFilter}
                  onChange={(e) => setResultsLevelFilter(e.target.value)}
                  className="p-2 bg-stone-50 border border-stone-200 rounded-xl text-xs cursor-pointer"
                >
                  <option value="">Alle niveaus</option>
                  {Object.keys(AVI_COLORS).map(l => <option key={l} value={l}>{l}</option>)}
                </select>

                <button
                  onClick={() => setShowArchivedResults(!showArchivedResults)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                    showArchivedResults ? 'bg-stone-800 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {showArchivedResults ? '📦 Archief' : '📋 Actief'}
                </button>

                <button
                  onClick={handleExportResultsCSV}
                  disabled={filteredResults.length === 0}
                  className="px-3 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exporteer CSV
                </button>
              </div>

              {filteredResults.length === 0 ? (
                <div className="bg-white p-12 rounded-3xl text-center border border-stone-200">
                  <div className="text-4xl mb-2">{showArchivedResults ? '📦' : '📖'}</div>
                  <h4 className="text-base font-bold text-stone-800 font-lexend">
                    {showArchivedResults ? 'Geen gearchiveerde resultaten' : 'Nog geen resultaten geregistreerd'}
                  </h4>
                  <p className="text-xs text-stone-500 mt-1">
                    {showArchivedResults
                      ? 'Resultaten die je archiveert, verschijnen hier.'
                      : 'Zodra leerlingen een tekst lezen en de vragen beantwoorden, verschijnen hun WPM, score en opnames hier.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {studentNames.map(name => {
                    const studentResults = resultsByStudent[name].sort((a, b) => b.date.localeCompare(a.date));
                    const avgScore = Math.round(studentResults.reduce((s, r) => s + r.score, 0) / studentResults.length);
                    const isExpanded = expandedStudents.has(name);
                    const klas = studentResults[0]?.studentKlas;

                    return (
                      <div key={name} className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
                        <button
                          onClick={() => toggleStudentExpanded(name)}
                          className="w-full flex items-center justify-between gap-3 p-4 hover:bg-stone-50 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <span className={`text-stone-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}>▶</span>
                            <div className="text-left">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-stone-900 text-sm font-lexend">{name}</span>
                                {klas && (
                                  <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[11px] font-bold">{klas}</span>
                                )}
                              </div>
                              <span className="text-[11px] text-stone-500">{studentResults.length} leesbeurt(en)</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-4 text-xs font-mono font-bold">
                            <div className="text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                              Gem. {avgScore}%
                            </div>
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="border-t border-stone-100 divide-y divide-stone-100">
                            {studentResults.map(res => (
                              <div key={res.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-xs font-bold">
                                      {res.level}
                                    </span>
                                    <span className="text-xs text-stone-400 font-mono">{res.date}</span>
                                  </div>
                                  <div className="text-xs text-stone-600 mt-1">
                                    {res.storyTitle} ({res.storyCode})
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap">
                                  <div className="text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 text-xs font-mono font-bold">
                                    {res.score}% Begrip
                                  </div>
                                  <div className="text-stone-700 bg-stone-100 px-2.5 py-1 rounded-lg text-xs font-mono font-bold">
                                    {res.wpm} WPM
                                  </div>
                                  {res.audioBlobUrl && (
                                    <audio controls src={res.audioBlobUrl} className="h-8 max-w-[130px]" />
                                  )}

                                  <button
                                    onClick={() => onArchiveResult(res.id, !res.archived)}
                                    title={res.archived ? 'Terugzetten naar actief overzicht' : 'Archiveren (verbergen, niet verwijderen)'}
                                    className="p-1.5 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-lg cursor-pointer"
                                  >
                                    {res.archived ? '↩️' : '📦'}
                                  </button>

                                  {confirmDeleteResultId === res.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        onClick={() => handleConfirmDeleteResult(res.id)}
                                        className="px-2 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                      >
                                        Bevestig
                                      </button>
                                      <button
                                        onClick={() => setConfirmDeleteResultId(null)}
                                        className="px-2 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-lg text-[11px] font-bold cursor-pointer"
                                      >
                                        Annuleer
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => setConfirmDeleteResultId(res.id)}
                                      title="Definitief verwijderen"
                                      className="p-1.5 bg-red-50 hover:bg-red-100 text-red-500 rounded-lg cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: SETTINGS */}
          {activeTab === 'settings' && (
            <div className="max-w-2xl mx-auto space-y-6">
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-xs">
                <h3 className="text-lg font-bold text-stone-900 font-lexend mb-4">
                  Leerkracht & School Gegevens
                </h3>

                {settingsSaved && (
                  <div className="p-3 mb-4 bg-emerald-50 text-emerald-800 text-xs rounded-xl border border-emerald-200 font-bold flex items-center gap-2">
                    <Check className="w-4 h-4" />
                    Instellingen opgeslagen!
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      Naam leerkracht
                    </label>
                    <input
                      type="text"
                      value={teacherName}
                      onChange={(e) => setTeacherName(e.target.value)}
                      placeholder="bijv. Meester Frank"
                      className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                      E-mailadres voor leesrapporten
                    </label>
                    <input
                      type="email"
                      value={teacherEmail}
                      onChange={(e) => setTeacherEmail(e.target.value)}
                      placeholder="meesterfrank.kbk@gmail.com"
                      className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm font-mono"
                    />
                    <p className="text-[11px] text-stone-500 mt-1">
                      Hier naartoe kunnen leerlingen met 1 klik hun diploma en resultaten mailen.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                        School
                      </label>
                      <input
                        type="text"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder="bijv. Vrije Basisschool"
                        className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                        Klas
                      </label>
                      <input
                        type="text"
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        placeholder="bijv. 4de leerjaar"
                        className="w-full p-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-4">
                    <button
                      onClick={handleSaveSettings}
                      className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-2xl shadow-sm text-sm font-lexend cursor-pointer"
                    >
                      Instellingen Opslaan
                    </button>
                  </div>
                </div>
              </div>

              {/* Library Backup & JSON Export */}
              <div className="bg-white p-6 rounded-3xl border-2 border-amber-200">
                <h4 className="text-sm font-bold text-stone-900 font-lexend mb-2 flex items-center gap-1.5">
                  💾 Bibliotheek Backup & Delen (JSON)
                </h4>
                <p className="text-xs text-stone-600 mb-4">
                  Je bibliotheek wordt automatisch bewaard op de server, maar een eigen back-up blijft de veiligste gewoonte. Download regelmatig - zeker na een grote import - een kopie van alle {stories.length} teksten. Handig ook om te delen met collega-leerkrachten.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={handleExportJSON}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download JSON Bibliotheek ({stories.length} teksten)
                  </button>

                  <label className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Importeer JSON bestand (vervangt alles)</span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleImportJSONFile}
                      className="hidden"
                    />
                  </label>

                  <label className="px-4 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Voeg toe uit JSON (samenvoegen)</span>
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleMergeImportJSONFile}
                      className="hidden"
                    />
                  </label>

                  <button
                    onClick={handleClearAllStories}
                    className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ml-auto"
                  >
                    <X className="w-4 h-4" />
                    Verwijder alle teksten
                  </button>
                </div>
              </div>

              {/* Codes en titels opruimen (eerst voorbeeld, dan bevestigen) */}
              <div className="bg-white p-6 rounded-3xl border border-stone-200 mt-6">
                <h4 className="text-sm font-bold text-stone-900 font-lexend mb-2 flex items-center gap-1.5">
                  🧹 Codes opruimen
                </h4>
                <p className="text-xs text-stone-600 mb-4">
                  Zoekt teksten met dezelfde code en titels die op een punt eindigen. Je ziet eerst een voorbeeld; er verandert niets tot je bevestigt. Resultaten en opnames blijven aan hun tekst gekoppeld. Voor het bewaren maakt de server automatisch een back-up van de vorige versie.
                </p>
                <button
                  type="button"
                  onClick={() => { setOpruimMelding(null); setOpruimVoorstel(maakOpruimVoorstel(stories)); }}
                  className="px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold rounded-xl cursor-pointer"
                >
                  Toon voorbeeld
                </button>
                {opruimVoorstel && (
                  <div className="mt-4 text-xs text-stone-700 space-y-3">
                    {opruimVoorstel.wijzigingen.length === 0 ? (
                      <p className="font-bold text-emerald-700">Niets te doen: alles is al in orde.</p>
                    ) : (
                      <>
                        <ul className="space-y-1.5">
                          {opruimVoorstel.wijzigingen.map(w => (
                            <li key={w.id} className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2">
                              <strong>{w.oudeTitel}</strong>
                              {w.nieuweCode && <span className="block">Code: <code>{w.oudeCode}</code> &rarr; <code className="font-bold">{w.nieuweCode}</code></span>}
                              {w.nieuweTitel && <span className="block">Titel: "{w.oudeTitel}" &rarr; "{w.nieuweTitel}"</span>}
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          disabled={opruimBezig}
                          onClick={async () => {
                            setOpruimBezig(true);
                            onImportLibrary(pasOpruimingToe(stories, opruimVoorstel.wijzigingen));
                            const r = onBevestigBewaard ? await onBevestigBewaard() : { ok: true };
                            setOpruimBezig(false);
                            setOpruimMelding(r.ok ? `Klaar: ${opruimVoorstel.wijzigingen.length} teksten aangepast (door de server bevestigd).` : `Let op: de wijziging is NIET op de server bewaard. ${r.fout || ''}`);
                            if (r.ok) setOpruimVoorstel(null);
                          }}
                          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-extrabold rounded-xl cursor-pointer"
                        >
                          {opruimBezig ? 'Bezig...' : `Pas deze ${opruimVoorstel.wijzigingen.length} wijzigingen toe`}
                        </button>
                      </>
                    )}
                    {opruimVoorstel.blijftDubbel.length > 0 && (
                      <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                        Nog steeds dubbel (wordt niet aangeraakt): {opruimVoorstel.blijftDubbel.map(d => `${d.code} (${d.titels.join(', ')})`).join('; ')}
                      </p>
                    )}
                  </div>
                )}
                {opruimMelding && (
                  <p className={`mt-3 text-xs font-bold rounded-xl px-3 py-2 ${opruimMelding.startsWith('Klaar') ? 'text-emerald-800 bg-emerald-50 border border-emerald-200' : 'text-red-700 bg-red-50 border border-red-200'}`}>{opruimMelding}</p>
                )}
              </div>

              {/* Stap 0: gegevenscontrole (alleen lezen) en volledige resultaten-back-up */}
              <div className="bg-white p-6 rounded-3xl border border-stone-200 mt-6">
                <h4 className="text-sm font-bold text-stone-900 font-lexend mb-2 flex items-center gap-1.5">
                  🔎 Gegevenscontrole (alleen lezen)
                </h4>
                <p className="text-xs text-stone-600 mb-4">
                  Controleert of alle afbeeldingen en opnames waar je teksten en resultaten naar verwijzen echt op de server staan, en hoe de automatische back-ups eruitzien. Er wordt niets gewijzigd.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={handleCheckData}
                    disabled={isCheckingData}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${isCheckingData ? 'animate-spin' : ''}`} />
                    {isCheckingData ? 'Controleren...' : 'Controleer mijn gegevens'}
                  </button>
                  <button
                    onClick={handleExportResultsJSON}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Download alle resultaten volledig (JSON, {results.length})
                  </button>
                </div>

                {dataCheckError && (
                  <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mt-3">{dataCheckError}</p>
                )}

                {dataCheck && (
                  <div className="mt-4 space-y-2 text-xs text-stone-700">
                    <p>📚 <b>{dataCheck.teksten.aantal}</b> teksten met samen <b>{dataCheck.teksten.vragen}</b> vragen.
                      {dataCheck.teksten.zonderVragen.length > 0 && <span className="text-red-600 font-bold"> Zonder vragen: {dataCheck.teksten.zonderVragen.join(', ')}.</span>}
                    </p>
                    {dataCheck.teksten.zonderMoeilijkeWoorden.length > 0 && (
                      <p className="text-amber-700">ℹ️ Zonder moeilijke woorden: {dataCheck.teksten.zonderMoeilijkeWoorden.join(', ')}.</p>
                    )}
                    <p className={dataCheck.afbeeldingen.ontbreken.length ? 'text-red-600 font-bold' : 'text-emerald-700 font-bold'}>
                      🖼️ Afbeeldingen: {dataCheck.afbeeldingen.gebruiktInTeksten} gebruikt in teksten, {dataCheck.afbeeldingen.inOpslag} in de opslag.
                      {dataCheck.afbeeldingen.ontbreken.length
                        ? ` ${dataCheck.afbeeldingen.ontbreken.length} ONTBREKEN: ` + dataCheck.afbeeldingen.ontbreken.map((m: any) => m.title).join(', ')
                        : ' Alle aanwezig ✓'}
                    </p>
                    <p className={dataCheck.opnames.ontbreken.length ? 'text-red-600 font-bold' : 'text-emerald-700 font-bold'}>
                      🎙️ Opnames: {dataCheck.opnames.resultatenMetOpname} resultaten met opname, {dataCheck.opnames.inOpslag} in de opslag.
                      {dataCheck.opnames.ontbreken.length ? ` ${dataCheck.opnames.ontbreken.length} ONTBREKEN.` : ' Alle aanwezig ✓'}
                    </p>
                    <p>📊 <b>{dataCheck.resultaten.aantal}</b> resultaten op de server.</p>
                    <p>🕒 Back-ups van teksten: {dataCheck.backups.teksten.length} stuks, maar slechts <b>{dataCheck.backups.verschillendeVersiesTeksten}</b> verschillende versie(s). Back-ups van resultaten: {dataCheck.backups.resultaten.length} stuks, <b>{dataCheck.backups.verschillendeVersiesResultaten}</b> verschillende versie(s).</p>
                    <p className="text-[11px] text-stone-400">Gelezen op {new Date(dataCheck.gelezenOp).toLocaleString('nl-BE')}. Je kan dit scherm kopiëren of er een screenshot van maken.</p>
                  </div>
                )}
              </div>

              {/* Automatic server-side backups */}
              <div className="bg-white p-6 rounded-3xl border border-stone-200 mt-6">
                <h4 className="text-sm font-bold text-stone-900 font-lexend mb-2 flex items-center gap-1.5">
                  🕒 Automatische back-ups
                </h4>
                <p className="text-xs text-stone-600 mb-4">
                  Bij elke echte wijziging bewaart de server automatisch de vorige versie (de laatste 15), en per dag één momentopname die 45 dagen bewaard blijft. Mocht er ooit iets misgaan, kan je hier terug naar een vorige versie.
                </p>

                <button
                  onClick={handleLoadBackups}
                  disabled={isLoadingBackups}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 disabled:opacity-60 text-stone-800 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingBackups ? 'animate-spin' : ''}`} />
                  {isLoadingBackups ? 'Laden...' : 'Toon beschikbare back-ups'}
                </button>

                {backupError && (
                  <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mt-3">
                    {backupError}
                  </p>
                )}

                {backups.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {backups.map(b => (
                      <div key={b.index} className="flex items-center justify-between gap-3 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5">
                        <div className="text-xs text-stone-700">
                          <span className="font-bold">{new Date(b.timestamp).toLocaleString('nl-BE')}</span>
                          <span className="text-stone-400"> — {b.count} teksten</span>
                        </div>
                        <button
                          onClick={() => handleRestoreBackup(b.index)}
                          disabled={isRestoringBackup}
                          className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-[11px] font-bold rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Herstel deze versie
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {dagBackups.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-bold text-stone-700 mb-2">Eén momentopname per dag (45 dagen bewaard)</p>
                    <div className="space-y-2">
                      {dagBackups.map(d => (
                        <div key={d.sleutel} className="flex items-center justify-between gap-3 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5">
                          <div className="text-xs text-stone-700">
                            <span className="font-bold">{new Date(d.dag).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                            <span className="text-stone-400"> — {d.count} teksten (toestand vóór de eerste wijziging van die dag)</span>
                          </div>
                          <button
                            onClick={() => handleRestoreBackup(-1, d.sleutel)}
                            disabled={isRestoringBackup}
                            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-[11px] font-bold rounded-lg cursor-pointer whitespace-nowrap"
                          >
                            Herstel deze versie
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>

      </div>
    </div>
  );
};
