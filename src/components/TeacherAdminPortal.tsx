import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileJson,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  deleteQuiz,
  fetchAllSubmissions,
  publishQuiz,
  resetStudentAttempt,
  subscribeSubmissions,
  toggleQuizActive,
} from '../lib/examService';
import {
  buildQuizDefinition,
  downloadTemplateJson,
  parseQuizJson,
  SAMPLE_QUIZ_OBJECT,
  type ParsedQuizDraft,
} from '../lib/quizJson';
import type { QuizDefinition, StudentSubmission } from '../types/quiz';

interface TeacherAdminPortalProps {
  quizzes: QuizDefinition[];
  dbError: string | null;
  adminEmail: string;
  onSignOut: () => void | Promise<void>;
}

export const TeacherAdminPortal: React.FC<TeacherAdminPortalProps> = ({
  quizzes,
  dbError,
  adminEmail,
  onSignOut,
}) => {
  const [tab, setTab] = useState<'create' | 'manage' | 'results' | 'search'>('create');

  // JSON Studio state
  const [rawJson, setRawJson] = useState<string>(() =>
    JSON.stringify(SAMPLE_QUIZ_OBJECT, null, 2)
  );
  const [draft, setDraft] = useState<ParsedQuizDraft>(() => ({
    title: SAMPLE_QUIZ_OBJECT.title,
    subject: SAMPLE_QUIZ_OBJECT.subject,
    timerMinutes: SAMPLE_QUIZ_OBJECT.timerMinutes,
    timerSeconds: SAMPLE_QUIZ_OBJECT.timerSeconds,
    accessCode: SAMPLE_QUIZ_OBJECT.accessCode,
    strictWindowSwitch: SAMPLE_QUIZ_OBJECT.strictWindowSwitch,
    strictScreenshotBlock: SAMPLE_QUIZ_OBJECT.strictScreenshotBlock,
    shuffleQuestions: SAMPLE_QUIZ_OBJECT.shuffleQuestions,
    questions: SAMPLE_QUIZ_OBJECT.questions,
  }));
  const [jsonApplied, setJsonApplied] = useState(true);
  const [editingQuizId, setEditingQuizId] = useState<string | undefined>(undefined);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishMsg, setPublishMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [bulkMarks, setBulkMarks] = useState<number>(2);
  const [dragOver, setDragOver] = useState(false);
  const [manageSearchQuery, setManageSearchQuery] = useState('');
  const [resultsExamQuery, setResultsExamQuery] = useState('');
  const [deletingQuizId, setDeletingQuizId] = useState('');
  const [deleteQuizMsg, setDeleteQuizMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Results monitoring state
  const [selectedResultsQuizId, setSelectedResultsQuizId] = useState<string>('');
  const [submissions, setSubmissions] = useState<StudentSubmission[]>([]);
  const matchingManageQuizzes = useMemo(() => {
    const query = manageSearchQuery.trim().toLowerCase();
    return quizzes.filter((quiz) =>
      `${quiz.subject} ${quiz.title}`.toLowerCase().includes(query)
    );
  }, [quizzes, manageSearchQuery]);
  const matchingResultQuizzes = useMemo(() => {
    const query = resultsExamQuery.trim().toLowerCase();
    return quizzes.filter((quiz) =>
      `${quiz.subject} ${quiz.title}`.toLowerCase().includes(query)
    );
  }, [quizzes, resultsExamQuery]);

  // Cross-exam student result search state
  const [allSubmissions, setAllSubmissions] = useState<StudentSubmission[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchDone, setSearchDone] = useState(false);

  useEffect(() => {
    if (!matchingResultQuizzes.some((quiz) => quiz.id === selectedResultsQuizId)) {
      const nextQuizId = matchingResultQuizzes[0]?.id || '';
      if (nextQuizId !== selectedResultsQuizId) setSelectedResultsQuizId(nextQuizId);
    }
  }, [matchingResultQuizzes, selectedResultsQuizId]);

  useEffect(() => {
    if (!selectedResultsQuizId) {
      setSubmissions([]);
      return;
    }
    const unsub = subscribeSubmissions(selectedResultsQuizId, setSubmissions);
    return () => unsub();
  }, [selectedResultsQuizId]);

  const totalDraftMarks = useMemo(
    () => draft.questions.reduce((sum, q) => sum + Number(q.marks || 0), 0),
    [draft.questions]
  );

  const runStudentSearch = async () => {
    setSearchLoading(true);
    setSearchDone(false);
    try {
      const all = await fetchAllSubmissions();
      const q = searchQuery.trim().toLowerCase();
      setSearchDone(true);
      if (!q) {
        setAllSubmissions([]);
        return;
      }
      setAllSubmissions(
        all.filter(
          (s) =>
            (s.studentName || '').toLowerCase().includes(q) ||
            (s.studentEmail || '').toLowerCase().includes(q) ||
            (s.studentId || '').toLowerCase().includes(q) ||
            (s.subject || '').toLowerCase().includes(q) ||
            (s.quizTitle || '').toLowerCase().includes(q)
        )
      );
    } catch {
      setSearchDone(true);
      setAllSubmissions([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const applyJsonText = (text: string) => {
    setRawJson(text);
    setPublishMsg(null);
    if (!text.trim()) {
      setParseErrors(['Quiz JSON is empty.']);
      setJsonApplied(false);
      return;
    }

    const res = parseQuizJson(text);
    if (res.errors.length > 0 || !res.draft) {
      setParseErrors(res.errors);
      setJsonApplied(false);
      return;
    }
    setParseErrors([]);
    setDraft(res.draft);
    setJsonApplied(true);
  };

  const handleJsonTextChange = (text: string) => {
    setRawJson(text);
    setPublishMsg(null);
    setJsonApplied(false);
    setParseErrors(text.trim() ? parseQuizJson(text).errors : []);
  };

  const handleClearJson = () => {
    setRawJson('');
    setParseErrors([]);
    setJsonApplied(false);
    setEditingQuizId(undefined);
    setPublishMsg(null);
  };

  const handleApplyJson = () => applyJsonText(rawJson);

  const handleFileUpload = async (file: File) => {
    const text = await file.text();
    setEditingQuizId(undefined);
    applyJsonText(text);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleFileUpload(file);
    }
  };

  const updateQuestionField = (
    idx: number,
    patch: Partial<ParsedQuizDraft['questions'][number]>
  ) => {
    setDraft((prev) => {
      const next = [...prev.questions];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, questions: next };
    });
  };

  const applyBulkMarks = () => {
    if (!Number.isFinite(bulkMarks) || bulkMarks <= 0) return;
    setDraft((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => ({ ...q, marks: Number(bulkMarks) })),
    }));
  };

  const handleAddBlankQuestion = () => {
    setDraft((prev) => ({
      ...prev,
      questions: [
        ...prev.questions,
        {
          id: `q_${prev.questions.length + 1}`,
          question: 'New question prompt...',
          options: ['Option A', 'Option B', 'Option C', 'Option D'],
          correctIndex: 0,
          marks: 1,
        },
      ],
    }));
  };

  const handleRemoveQuestion = (idx: number) => {
    if (draft.questions.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      questions: prev.questions.filter((_, i) => i !== idx),
    }));
  };

  const handlePublish = async () => {
    setPublishMsg(null);
    if (!jsonApplied || !rawJson.trim() || parseErrors.length > 0) {
      setPublishMsg({
        type: 'error',
        text: 'Enter valid quiz JSON and click Apply JSON before publishing.',
      });
      return;
    }
    if (!draft.subject.trim() || !draft.title.trim()) {
      setPublishMsg({
        type: 'error',
        text: 'Subject and Quiz Title are required.',
      });
      return;
    }
    if (draft.timerMinutes === 0 && draft.timerSeconds === 0) {
      setPublishMsg({
        type: 'error',
        text: 'Timer must be greater than 0 seconds.',
      });
      return;
    }

    setPublishBusy(true);
    try {
      const quizObj = buildQuizDefinition(draft, editingQuizId, true);
      await publishQuiz(quizObj);
      setPublishMsg({
        type: 'success',
        text: `Published "${quizObj.title}" (${quizObj.subject}) with ${quizObj.questions.length} questions and ${quizObj.totalMarks} total marks to Firebase RTDB.`,
      });
      setSelectedResultsQuizId(quizObj.id);
      setEditingQuizId(undefined);
    } catch (err) {
      setPublishMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to publish quiz to Firebase Realtime Database.',
      });
    } finally {
      setPublishBusy(false);
    }
  };

  const handleDeleteQuiz = async (quiz: QuizDefinition) => {
    if (deletingQuizId) return;
    const confirmed = window.confirm(
      `Permanently delete "${quiz.title}" from Published Quizzes? Its student submissions and attempt history will be kept. This action cannot be undone.`
    );
    if (!confirmed) return;

    setDeleteQuizMsg(null);
    setDeletingQuizId(quiz.id);
    try {
      await deleteQuiz(quiz.id);
      setDeleteQuizMsg({
        type: 'success',
        text: `"${quiz.title}" was permanently deleted from Published Quizzes. Student submissions and attempt history were kept.`,
      });
    } catch (error) {
      setDeleteQuizMsg({
        type: 'error',
        text:
          error instanceof Error
            ? `Could not delete "${quiz.title}": ${error.message}`
            : `Could not delete "${quiz.title}" from Firebase Realtime Database.`,
      });
    } finally {
      setDeletingQuizId('');
    }
  };

  const handleLoadQuizIntoEditor = (quiz: QuizDefinition) => {
    setEditingQuizId(quiz.id);
    const loadedDraft: ParsedQuizDraft = {
      title: quiz.title,
      subject: quiz.subject,
      timerMinutes: quiz.timerMinutes,
      timerSeconds: quiz.timerSeconds,
      accessCode: quiz.accessCode || '',
      strictWindowSwitch: quiz.strictWindowSwitch,
      strictScreenshotBlock: quiz.strictScreenshotBlock,
      shuffleQuestions: quiz.shuffleQuestions,
      questions: quiz.questions,
    };
    setDraft(loadedDraft);
    setRawJson(JSON.stringify(loadedDraft, null, 2));
    setJsonApplied(true);
    setParseErrors([]);
    setPublishMsg(null);
    setTab('create');
  };

  const handleExportCsv = () => {
    if (submissions.length === 0) return;
    const headers = [
      'Student ID',
      'Student Name',
      'Email',
      'Subject',
      'Quiz Title',
      'Score',
      'Total Marks',
      'Percentage',
      'Time Taken (s)',
      'Submission Reason',
      'Violations Count',
      'Submitted At',
    ];
    const rows = submissions.map((s) => [
      s.studentId,
      s.studentName,
      s.studentEmail || '',
      s.subject,
      s.quizTitle,
      String(s.score),
      String(s.totalMarks),
      `${s.percentage}%`,
      String(s.timeTakenSeconds),
      s.reason,
      String(s.violations?.length || 0),
      new Date(s.submittedAt).toISOString(),
    ]);
    const csv = [headers, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exam-results-${selectedResultsQuizId}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };



  return (
    <div className="portal-shell">
      <div className="admin-subnav">
        <button
          type="button"
          className={`tab-btn ${tab === 'create' ? 'active' : ''}`}
          onClick={() => setTab('create')}
        >
          <FileJson size={16} />
          JSON Quiz Studio
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'manage' ? 'active' : ''}`}
          onClick={() => setTab('manage')}
        >
          <ShieldCheck size={16} />
          Published Quizzes ({quizzes.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'results' ? 'active' : ''}`}
          onClick={() => setTab('results')}
        >
          <Users size={16} />
          Live Results ({submissions.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'search' ? 'active' : ''}`}
          onClick={() => setTab('search')}
        >
          <Search size={16} />
          Find Student Results
        </button>
      </div>

      <div className="admin-user-bar">
        <span className="muted">
          Signed in as <strong>{adminEmail}</strong> - Admin
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onSignOut()}>
          Sign out
        </button>
      </div>

      {dbError && (
        <div className="alert alert-danger" style={{ marginBottom: '1rem' }}>
          <AlertTriangle size={18} />
          <span>{dbError}</span>
        </div>
      )}

      {tab === 'create' && (
        <div className="studio-grid">
          <section className="card">
            <div className="card-head">
              <div>
                <h3>1. Import Quiz JSON File</h3>
                <p className="muted">
                  Upload a <code>.json</code> file or edit JSON directly to set subject,
                  timer, and per-question marks.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={downloadTemplateJson}
              >
                <Download size={15} />
                Template JSON
              </button>
            </div>

            <div
              className={`dropzone ${dragOver ? 'dragover' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              <Upload size={24} />
              <p>
                Drag & drop your quiz <code>.json</code> file here, or
              </p>
              <label className="btn btn-secondary btn-sm">
                Choose JSON File
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload(file);
                  }}
                />
              </label>
            </div>

            <label className="field" style={{ marginTop: '1rem' }}>
              <span>Paste / Type Quiz JSON</span>
              <textarea
                className="json-textarea mono"
                rows={16}
                value={rawJson}
                onChange={(e) => handleJsonTextChange(e.target.value)}
                spellCheck={false}
              />
            </label>

            <div className="row-actions json-editor-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!rawJson}
                onClick={handleClearJson}
              >
                Clear
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!rawJson.trim() || parseErrors.length > 0}
                onClick={handleApplyJson}
              >
                Apply JSON
              </button>
            </div>

            {parseErrors.length > 0 && (
              <div className="alert alert-danger" style={{ marginTop: '0.75rem' }}>
                <div>
                  <strong>JSON Validation Issues:</strong>
                  <ul style={{ margin: '0.35rem 0 0 1.2rem' }}>
                    {parseErrors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            {parseErrors.length === 0 && (
              <p className="muted json-editor-status" role="status">
                {!rawJson.trim()
                  ? 'Editor cleared. Paste quiz JSON, then click Apply JSON.'
                  : jsonApplied
                    ? 'Valid JSON is loaded into the quiz settings.'
                    : 'JSON is valid. Click Apply JSON to load it into the quiz settings.'}
              </p>
            )}
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h3>2. Configure Subject, Timer & Question Marks</h3>
                <p className="muted">
                  Customize every setting from your JSON before publishing to Firebase.
                </p>
              </div>
              <span className="pill pill-marks">
                Total: {totalDraftMarks} Marks - {draft.questions.length} Qs
              </span>
            </div>

            <div className="field-row">
              <label className="field">
                <span>Subject *</span>
                <input
                  type="text"
                  value={draft.subject}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, subject: e.target.value }))
                  }
                  placeholder="e.g. Physics, Mathematics"
                />
              </label>

              <label className="field">
                <span>Quiz Title *</span>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="Midterm Examination"
                />
              </label>
            </div>

            <div className="field-row three-col">
              <label className="field">
                <span>Timer (Minutes)</span>
                <input
                  type="number"
                  min={0}
                  max={360}
                  value={draft.timerMinutes}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      timerMinutes: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </label>

              <label className="field">
                <span>Timer (Seconds)</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={draft.timerSeconds}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      timerSeconds: Math.min(
                        59,
                        Math.max(0, Number(e.target.value) || 0)
                      ),
                    }))
                  }
                />
              </label>

              <label className="field">
                <span>Access Code (Optional)</span>
                <input
                  type="text"
                  value={draft.accessCode}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, accessCode: e.target.value }))
                  }
                  placeholder="Leave blank for open"
                />
              </label>
            </div>

            <div className="toggles-row">
              <label className="checkbox-pill">
                <input
                  type="checkbox"
                  checked={draft.strictWindowSwitch}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      strictWindowSwitch: e.target.checked,
                    }))
                  }
                />
                Auto-submit on Window/Tab Switch
              </label>

              <label className="checkbox-pill">
                <input
                  type="checkbox"
                  checked={draft.strictScreenshotBlock}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      strictScreenshotBlock: e.target.checked,
                    }))
                  }
                />
                Auto-submit on Screenshot Shortcut
              </label>

              <label className="checkbox-pill">
                <input
                  type="checkbox"
                  checked={draft.shuffleQuestions}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      shuffleQuestions: e.target.checked,
                    }))
                  }
                />
                Shuffle Questions
              </label>
            </div>

            <div className="bulk-marks-bar">
              <span>Set uniform marks for all questions:</span>
              <div className="bulk-marks-actions">
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={bulkMarks}
                  onChange={(e) => setBulkMarks(Number(e.target.value))}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={applyBulkMarks}
                >
                  Apply to All
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleAddBlankQuestion}
                >
                  <Plus size={14} /> Add Question
                </button>
              </div>
            </div>

            <div className="questions-editor-list">
              {draft.questions.map((q, idx) => (
                <div key={`${q.id}-${idx}`} className="question-editor-item">
                  <div className="qe-top">
                    <span className="pill pill-info">Q{idx + 1}</span>
                    <div className="qe-marks-group">
                      <label>
                        Marks:
                        <input
                          type="number"
                          min={0.5}
                          step={0.5}
                          value={q.marks}
                          onChange={(e) =>
                            updateQuestionField(idx, {
                              marks: Math.max(0.5, Number(e.target.value) || 1),
                            })
                          }
                        />
                      </label>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Remove question"
                        onClick={() => handleRemoveQuestion(idx)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    className="qe-prompt-input"
                    value={q.question}
                    onChange={(e) =>
                      updateQuestionField(idx, { question: e.target.value })
                    }
                  />

                  <div className="qe-options-grid">
                    {q.options.map((opt, optIdx) => (
                      <div key={optIdx} className="qe-opt-row">
                        <input
                          type="radio"
                          name={`correct-${idx}`}
                          checked={q.correctIndex === optIdx}
                          onChange={() =>
                            updateQuestionField(idx, { correctIndex: optIdx })
                          }
                          title="Mark as correct option"
                        />
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => {
                            const updatedOpts = [...q.options];
                            updatedOpts[optIdx] = e.target.value;
                            updateQuestionField(idx, { options: updatedOpts });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {publishMsg && (
              <div
                className={`alert ${
                  publishMsg.type === 'success' ? 'alert-success' : 'alert-danger'
                }`}
                style={{ marginTop: '1rem' }}
              >
                {publishMsg.type === 'success' ? (
                  <CheckCircle2 size={18} />
                ) : (
                  <AlertTriangle size={18} />
                )}
                <span>{publishMsg.text}</span>
              </div>
            )}

            <div className="publish-footer">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={publishBusy || !jsonApplied || parseErrors.length > 0}
                onClick={handlePublish}
              >
                <Upload size={18} />
                {publishBusy
                  ? 'Publishing to Firebase...'
                  : editingQuizId
                    ? 'Update Published Quiz in Firebase'
                    : 'Publish Quiz to Firebase'}
              </button>
            </div>
          </section>
        </div>
      )}

      {tab === 'manage' && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3>Published Examinations in Firebase Realtime Database</h3>
              <p className="muted">Search published exams by subject or title.</p>
            </div>
          </div>
          {quizzes.length > 0 && (
            <section className="exam-finder" aria-label="Search published exams">
              <div className="exam-finder-header">
                <div>
                  <span className="exam-finder-eyebrow">Published exams</span>
                  <h3 className="exam-finder-title">Find a quiz</h3>
                </div>
                <span className="exam-finder-count">
                  {matchingManageQuizzes.length} of {quizzes.length} exams
                </span>
              </div>
              <div className="exam-search-control">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  value={manageSearchQuery}
                  onChange={(e) => setManageSearchQuery(e.target.value)}
                  placeholder="Search by subject or exam name"
                  aria-label="Search published exams by subject or exam name"
                  autoComplete="off"
                />
                {manageSearchQuery && (
                  <button
                    type="button"
                    className="exam-search-clear"
                    aria-label="Clear published exam search"
                    onClick={() => setManageSearchQuery('')}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="exam-search-hint">
                Search using a subject name or exam title.
              </p>
            </section>
          )}
          {deleteQuizMsg && (
            <div
              className={`alert ${
                deleteQuizMsg.type === 'success' ? 'alert-success' : 'alert-danger'
              }`}
              role="status"
              style={{ marginBottom: '1rem' }}
            >
              <span>{deleteQuizMsg.text}</span>
            </div>
          )}
          {quizzes.length === 0 ? (
            <p className="muted">
              No quizzes published yet. Import a JSON quiz in the Studio tab.
            </p>
          ) : matchingManageQuizzes.length === 0 ? (
            <div className="empty-state" style={{ marginTop: '1rem' }}>
              <Search size={22} />
              <p className="muted">
                No published exams match "{manageSearchQuery}".
              </p>
            </div>
          ) : (
            <div className="quiz-manage-list">
              {matchingManageQuizzes.map((q) => (
                <div key={q.id} className="quiz-manage-row">
                  <div>
                    <div className="badge-row">
                      <span className="subject-tag">{q.subject}</span>
                      <span
                        className={`pill ${
                          q.isActive ? 'pill-success' : 'pill-warn'
                        }`}
                      >
                        {q.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <h4>{q.title}</h4>
                    <p className="muted">
                      {q.questions.length} Questions - {q.totalMarks} Total Marks -
                      Timer: {q.timerMinutes}m {q.timerSeconds}s - ID:{' '}
                      <code>{q.id}</code>
                    </p>
                  </div>

                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        void toggleQuizActive(q.id, !q.isActive)
                      }
                    >
                      {q.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleLoadQuizIntoEditor(q)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setSelectedResultsQuizId(q.id);
                        setTab('results');
                      }}
                    >
                      Results
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={Boolean(deletingQuizId)}
                      aria-label={`Delete ${q.title} permanently`}
                      onClick={() => void handleDeleteQuiz(q)}
                    >
                      <Trash2 size={14} />
                      {deletingQuizId === q.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'results' && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3>Live Proctored Submissions</h3>
              <p className="muted">
                Synced in real time from Firebase Realtime Database.
              </p>
            </div>
            <div className="row-actions">
              {matchingResultQuizzes.length > 0 && (
                <select
                  value={
                    matchingResultQuizzes.some((quiz) => quiz.id === selectedResultsQuizId)
                      ? selectedResultsQuizId
                      : matchingResultQuizzes[0]?.id || ''
                  }
                  onChange={(e) => setSelectedResultsQuizId(e.target.value)}
                >
                  {matchingResultQuizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      [{q.subject}] {q.title}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={submissions.length === 0 || matchingResultQuizzes.length === 0}
                onClick={handleExportCsv}
              >
                <Download size={15} />
                Export CSV
              </button>
            </div>
          </div>

          {quizzes.length > 0 && (
            <section className="exam-finder" aria-label="Search live exam results">
              <div className="exam-finder-header">
                <div>
                  <span className="exam-finder-eyebrow">Live results</span>
                  <h3 className="exam-finder-title">Find an exam</h3>
                </div>
                <span className="exam-finder-count">
                  {matchingResultQuizzes.length} of {quizzes.length} exams
                </span>
              </div>
              <div className="exam-search-control">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  value={resultsExamQuery}
                  onChange={(e) => setResultsExamQuery(e.target.value)}
                  placeholder="Search by subject or exam name"
                  aria-label="Search live results by subject or exam name"
                  autoComplete="off"
                />
                {resultsExamQuery && (
                  <button
                    type="button"
                    className="exam-search-clear"
                    aria-label="Clear live results exam search"
                    onClick={() => setResultsExamQuery('')}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="exam-search-hint">
                Search using a subject name or exam title.
              </p>
            </section>
          )}

          {quizzes.length === 0 ? (
            <div className="empty-state">
              <Users size={26} />
              <p className="muted">No quizzes are available to review yet.</p>
            </div>
          ) : matchingResultQuizzes.length === 0 ? (
            <div className="empty-state">
              <Search size={22} />
              <p className="muted">
                No exams match "{resultsExamQuery}".
              </p>
            </div>
          ) : submissions.length === 0 ? (
            <div className="empty-state">
              <Users size={26} />
              <p className="muted">No student submissions recorded for this exam yet.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Score</th>
                    <th>Time</th>
                    <th>Submission Trigger</th>
                    <th>Violations</th>
                    <th>Submitted</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.studentName}</strong>
                        <div className="muted mono">{s.studentId}</div>
                      </td>
                      <td>
                        <strong>
                          {s.score} / {s.totalMarks}
                        </strong>{' '}
                        <span className="muted">({s.percentage}%)</span>
                      </td>
                      <td className="mono">{s.timeTakenSeconds}s</td>
                      <td>
                        <span
                          className={`pill ${
                            s.reason === 'manual_submit'
                              ? 'pill-success'
                              : s.reason === 'timer_expired'
                                ? 'pill-warn'
                                : 'pill-danger'
                          }`}
                        >
                          {s.reason}
                        </span>
                      </td>
                      <td>{s.violations?.length || 0}</td>
                      <td>{new Date(s.submittedAt).toLocaleTimeString()}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="Reset student's Submit-Once lock"
                          onClick={() =>
                            void resetStudentAttempt(s.quizId, s.studentId)
                          }
                        >
                          <RotateCcw size={14} /> Reset
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}


      {tab === 'search' && (
        <section className="card">
          <div className="card-head">
            <div>
              <h3>Find a Student's Results</h3>
              <p className="muted">
                Search across all exams by student, subject, or exam name.
              </p>
            </div>
          </div>

          <form
            className="row-actions"
            style={{ marginTop: '0.75rem' }}
            onSubmit={(e) => {
              e.preventDefault();
              void runStudentSearch();
            }}
          >
            <input
              type="search"
              style={{ flex: 1 }}
              placeholder="Search by student, subject, or exam name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={searchLoading || !searchQuery.trim()}
            >
              <Search size={15} />
              {searchLoading ? 'Searching...' : 'Search Results'}
            </button>
          </form>

          {searchDone && allSubmissions.length === 0 ? (
            <div className="empty-state" style={{ marginTop: '1rem' }}>
              <Users size={24} />
              <p className="muted">No results found for "{searchQuery}".</p>
            </div>
          ) : allSubmissions.length > 0 ? (
            <div className="table-wrap" style={{ marginTop: '1rem' }}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Exam</th>
                    <th>Score</th>
                    <th>%</th>
                    <th>Time</th>
                    <th>Trigger</th>
                    <th>Violations</th>
                    <th>Submitted</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {allSubmissions.map((s) => (
                    <tr key={`${s.quizId}-${s.id}`}>
                      <td>
                        <strong>{s.studentName}</strong>
                        <div className="muted mono">{s.studentEmail || s.studentId}</div>
                      </td>
                      <td>
                        <strong>{s.quizTitle}</strong>
                        <div className="muted">{s.subject}</div>
                      </td>
                      <td>
                        <strong>
                          {s.score} / {s.totalMarks}
                        </strong>
                      </td>
                      <td>{s.percentage}%</td>
                      <td className="mono">{s.timeTakenSeconds}s</td>
                      <td>
                        <span
                          className={`pill ${
                            s.reason === 'manual_submit'
                              ? 'pill-success'
                              : s.reason === 'timer_expired'
                                ? 'pill-warn'
                                : 'pill-danger'
                          }`}
                        >
                          {s.reason}
                        </span>
                      </td>
                      <td>{s.violations?.length || 0}</td>
                      <td>{new Date(s.submittedAt).toLocaleString()}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="Reset this Submit-Once lock"
                          onClick={() =>
                            void resetStudentAttempt(s.quizId, s.studentId)
                          }
                        >
                          <RotateCcw size={14} /> Reset
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
};
