import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  EyeOff,
  Lock,
  Maximize2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAntiTheftExam } from '../hooks/useAntiTheftExam';
import {
  checkAlreadySubmittedOrAttempted,
  fetchAllSubmissions,
  startAndLockAttempt,
  submitExamOnce,
} from '../lib/examService';
import type { AppUser } from '../lib/auth';
import type {
  QuizDefinition,
  QuizQuestion,
  StudentSubmission,
  SubmissionReason,
  ViolationEvent,
} from '../types/quiz';

interface StudentExamPortalProps {
  quizzes: QuizDefinition[];
  loadingQuizzes: boolean;
  dbError: string | null;
  user: AppUser;
}

type PortalStage = 'hub' | 'select' | 'active' | 'submitted';

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function reasonBadgeLabel(reason: SubmissionReason): {
  label: string;
  tone: 'success' | 'warn' | 'danger';
} {
  switch (reason) {
    case 'manual_submit':
      return { label: 'Submitted Normally', tone: 'success' };
    case 'timer_expired':
      return { label: 'Auto-Submitted (Time Expired)', tone: 'warn' };
    case 'fullscreen_exit':
      return { label: 'Auto-Submitted (Exited Fullscreen)', tone: 'danger' };
    case 'window_switch':
      return { label: 'Auto-Submitted (Window/Tab Switched)', tone: 'danger' };
    case 'screenshot_attempt':
      return { label: 'Auto-Submitted (Screenshot Attempt)', tone: 'danger' };
  }
}

export const StudentExamPortal: React.FC<StudentExamPortalProps> = ({
  quizzes,
  loadingQuizzes,
  dbError,
  user,
}) => {
  const activeQuizzes = useMemo(
    () => quizzes.filter((q) => q.isActive),
    [quizzes]
  );

  const [selectedQuizId, setSelectedQuizId] = useState<string>('');
  const [examSearchQuery, setExamSearchQuery] = useState('');
  const matchingQuizzes = useMemo(() => {
    const query = examSearchQuery.trim().toLowerCase();
    return activeQuizzes.filter((quiz) =>
      `${quiz.subject} ${quiz.title}`.toLowerCase().includes(query)
    );
  }, [activeQuizzes, examSearchQuery]);
  const quizzesBySubject = useMemo(() => {
    const groups = new Map<string, QuizDefinition[]>();
    matchingQuizzes.forEach((quiz) => {
      const subject = quiz.subject.trim() || 'Other subjects';
      const group = groups.get(subject) || [];
      group.push(quiz);
      groups.set(subject, group);
    });
    return Array.from(groups.entries());
  }, [matchingQuizzes]);
  const [studentName] = useState(() => user.displayName || user.email.split('@')[0]);
  const [studentId] = useState(() => user.email.toLowerCase());
  const [studentEmail] = useState(() => user.email.toLowerCase());
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [myResults, setMyResults] = useState<StudentSubmission[]>([]);
  const [hubExamSearch, setHubExamSearch] = useState('');
  const [myResultsSearch, setMyResultsSearch] = useState('');
  const [resultsLoading, setResultsLoading] = useState(true);
  const [gateError, setGateError] = useState<string | null>(null);
  const [startingExam, setStartingExam] = useState(false);

  const [stage, setStage] = useState<PortalStage>('hub');
  const [reviewOnly, setReviewOnly] = useState(false);
  const [examQuestions, setExamQuestions] = useState<QuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [violations, setViolations] = useState<ViolationEvent[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<StudentSubmission | null>(null);

  // Refs prevent stale closures on instantaneous fullscreen/blur auto-submit
  const answersRef = useRef<Record<string, number>>({});
  const violationsRef = useRef<ViolationEvent[]>([]);
  const startedAtRef = useRef<number>(0);
  const hasSubmittedRef = useRef<boolean>(false);
  const activeQuizRef = useRef<QuizDefinition | null>(null);
  const examQuestionsRef = useRef<QuizQuestion[]>([]);

  // Student hub: fetch ALL submissions and keep only this Google user's results
  useEffect(() => {
    if (stage !== 'hub') return;
    let cancelled = false;
    setResultsLoading(true);
    fetchAllSubmissions()
      .then((all) => {
        if (cancelled) return;
        const email = user.email.toLowerCase();
        setMyResults(all.filter((s) => (s.studentEmail || s.studentId || '').toLowerCase() === email));
      })
      .catch(() => setMyResults([]))
      .finally(() => !cancelled && setResultsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [stage, user.email]);

  useEffect(() => {
    if (!selectedQuizId && activeQuizzes.length > 0) {
      setSelectedQuizId(activeQuizzes[0].id);
    }
  }, [activeQuizzes, selectedQuizId]);

  const selectedQuiz = useMemo(
    () =>
      matchingQuizzes.find((q) => q.id === selectedQuizId) ||
      matchingQuizzes[0] ||
      null,
    [matchingQuizzes, selectedQuizId]
  );
  const filteredMyResults = useMemo(() => {
    const query = myResultsSearch.trim().toLowerCase();
    return myResults.filter((result) =>
      `${result.subject} ${result.quizTitle}`.toLowerCase().includes(query)
    );
  }, [myResults, myResultsSearch]);
  const hubMatchingQuizzes = useMemo(() => {
    const query = hubExamSearch.trim().toLowerCase();
    return activeQuizzes.filter((quiz) =>
      `${quiz.subject} ${quiz.title}`.toLowerCase().includes(query)
    );
  }, [activeQuizzes, hubExamSearch]);

  const appendViolation = useCallback((event: ViolationEvent) => {
    violationsRef.current = [...violationsRef.current, event];
    setViolations(violationsRef.current);
  }, []);

  const performSubmission = useCallback(
    async (reason: SubmissionReason) => {
      if (hasSubmittedRef.current) return;
      const quiz = activeQuizRef.current;
      if (!quiz) return;

      hasSubmittedRef.current = true;
      setSubmitting(true);

      const questions = examQuestionsRef.current;
      const currentAnswers = answersRef.current;

      let score = 0;
      let correctCount = 0;

      for (const q of questions) {
        const chosen = currentAnswers[q.id];
        if (typeof chosen === 'number' && chosen === q.correctIndex) {
          score += Number(q.marks || 1);
          correctCount += 1;
        }
      }

      const totalMarks = questions.reduce((sum, q) => sum + Number(q.marks || 1), 0);
      const submittedAt = Date.now();
      const timeTakenSeconds = Math.max(
        1,
        Math.round((submittedAt - startedAtRef.current) / 1000)
      );
      const percentage =
        totalMarks > 0 ? Number(((score / totalMarks) * 100).toFixed(1)) : 0;

      try {
        const result = await submitExamOnce({
          quizId: quiz.id,
          quizTitle: quiz.title,
          subject: quiz.subject,
          studentName: studentName.trim(),
          studentId: studentId.trim(),
          studentEmail: studentEmail.trim() || undefined,
          answers: currentAnswers,
          reviewQuestions: questions,
          score: Number(score.toFixed(2)),
          totalMarks: Number(totalMarks.toFixed(2)),
          correctCount,
          totalQuestions: questions.length,
          percentage,
          startedAt: startedAtRef.current,
          submittedAt,
          timeTakenSeconds,
          reason,
          violations: violationsRef.current,
        });

        setReceipt(result.submission);
        setStage('submitted');
      } catch (err) {
        setGateError(
          err instanceof Error
            ? err.message
            : 'Failed to save submission to Firebase Realtime Database.'
        );
        // Still lock UI on submitted screen with local summary if Firebase write failed
        setReceipt({
          id: studentId.trim(),
          quizId: quiz.id,
          quizTitle: quiz.title,
          subject: quiz.subject,
          studentName: studentName.trim(),
          studentId: studentId.trim(),
          answers: currentAnswers,
          reviewQuestions: questions,
          score: Number(score.toFixed(2)),
          totalMarks: Number(totalMarks.toFixed(2)),
          correctCount,
          totalQuestions: questions.length,
          percentage,
          startedAt: startedAtRef.current,
          submittedAt,
          timeTakenSeconds,
          reason,
          violations: violationsRef.current,
        });
        setStage('submitted');
      } finally {
        setSubmitting(false);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => undefined);
        }
      }
    },
    [studentEmail, studentId, studentName]
  );

  const handleAutoSubmitFromSecurity = useCallback(
    (reason: SubmissionReason) => {
      void performSubmission(reason);
    },
    [performSubmission]
  );

  const {
    isFullscreen,
    privacyShieldReason,
    warningBanner,
    enterFullscreen,
    exitFullscreenSafely,
  } = useAntiTheftExam({
    isExamActive: stage === 'active',
    strictWindowSwitch: selectedQuiz?.strictWindowSwitch ?? true,
    strictScreenshotBlock: selectedQuiz?.strictScreenshotBlock ?? true,
    onViolationLogged: appendViolation,
    onAutoSubmit: handleAutoSubmitFromSecurity,
  });

  // Countdown Timer
  useEffect(() => {
    if (stage !== 'active') return;

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void performSubmission('timer_expired');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [stage, performSubmission]);

  const handleSelectOption = (questionId: string, optionIndex: number) => {
    if (hasSubmittedRef.current) return;
    const next = { ...answersRef.current, [questionId]: optionIndex };
    answersRef.current = next;
    setAnswers(next);
  };

  const handleClearAnswer = (questionId: string) => {
    if (hasSubmittedRef.current) return;
    const next = { ...answersRef.current };
    delete next[questionId];
    answersRef.current = next;
    setAnswers(next);
  };

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);

    if (!selectedQuiz) {
      setGateError('No active exam is currently available.');
      return;
    }

    if (!studentName.trim() || !studentId.trim()) {
      setGateError('Please enter both your Full Name and Student ID.');
      return;
    }

    if (
      selectedQuiz.accessCode &&
      accessCodeInput.trim() !== selectedQuiz.accessCode.trim()
    ) {
      setGateError('Invalid exam access code.');
      return;
    }

    setStartingExam(true);
    try {
      // 1. Check Submit-Once status in Firebase RTDB + localStorage
      const status = await checkAlreadySubmittedOrAttempted(
        selectedQuiz.id,
        studentId.trim()
      );
      if (status.blocked) {
        if (status.existingSubmission) {
          setReceipt(status.existingSubmission);
          setStage('submitted');
          return;
        }
        setGateError(
          status.reason === 'already_submitted'
            ? 'This Student ID has already submitted this exam. Only one submission is allowed.'
            : 'An attempt for this Student ID is already locked. Contact your teacher to reset it.'
        );
        return;
      }

      // 2. Request browser Fullscreen from the user gesture BEFORE revealing questions
      const fsOk = await enterFullscreen();
      if (!fsOk) {
        setGateError(
          'Fullscreen permission is mandatory to take this exam. Please allow fullscreen mode and try again.'
        );
        return;
      }

      // 3. Lock the attempt atomically in Firebase RTDB
      const lock = await startAndLockAttempt(
        selectedQuiz.id,
        studentId.trim(),
        studentName.trim()
      );
      if (!lock.ok) {
        await exitFullscreenSafely();
        setGateError(lock.error || 'Could not start exam attempt.');
        return;
      }

      // 4. Prepare questions and start timer
      const preparedQuestions = selectedQuiz.shuffleQuestions
        ? [...selectedQuiz.questions].sort(() => Math.random() - 0.5)
        : [...selectedQuiz.questions];

      activeQuizRef.current = selectedQuiz;
      examQuestionsRef.current = preparedQuestions;
      answersRef.current = {};
      violationsRef.current = [];
      startedAtRef.current = Date.now();
      hasSubmittedRef.current = false;

      const totalSecs = Math.max(
        10,
        (selectedQuiz.timerMinutes || 0) * 60 + (selectedQuiz.timerSeconds || 0)
      );

      setExamQuestions(preparedQuestions);
      setAnswers({});
      setViolations([]);
      setCurrentIndex(0);
      setRemainingSeconds(totalSecs);
      setStage('active');
    } catch (err) {
      await exitFullscreenSafely();
      setGateError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to Firebase Realtime Database. Check database URL & rules.'
      );
    } finally {
      setStartingExam(false);
    }
  };

  if (stage === 'submitted' && receipt) {
    const badge = reasonBadgeLabel(receipt.reason);
    const reviewQuestions =
      receipt.reviewQuestions ??
      (activeQuizRef.current?.id === receipt.quizId
        ? examQuestions
        : quizzes.find((quiz) => quiz.id === receipt.quizId)?.questions ?? []);
    return (
      <div className="portal-shell">
        <div className="card receipt-card">
          {!reviewOnly && (
            <div className="receipt-header">
              <div className="receipt-icon">
                <CheckCircle2 size={32} />
              </div>
              <div>
                <span className={`pill pill-${badge.tone}`}>{badge.label}</span>
                <h2>Exam Submission Locked</h2>
                <p className="muted">
                  Submit-Once policy verified and recorded in Firebase Realtime Database.
                </p>
              </div>
            </div>
          )}

          {!reviewOnly && (
            <div className="receipt-metrics">
              <div className="metric-box">
                <span className="metric-label">Score</span>
                <strong className="metric-value">
                  {receipt.score} / {receipt.totalMarks}
                </strong>
              </div>
              <div className="metric-box">
                <span className="metric-label">Percentage</span>
                <strong className="metric-value">{receipt.percentage}%</strong>
              </div>
              <div className="metric-box">
                <span className="metric-label">Correct Answers</span>
                <strong className="metric-value">
                  {receipt.correctCount} / {receipt.totalQuestions}
                </strong>
              </div>
              <div className="metric-box">
                <span className="metric-label">Time Taken</span>
                <strong className="metric-value">
                  {formatCountdown(receipt.timeTakenSeconds)}
                </strong>
              </div>
            </div>
          )}

          <section className="review-section">
            <h2>{reviewOnly ? 'Review Answers' : 'Quiz Review'}</h2>
            {!reviewOnly && (
              <p className="muted">
                Review your selected answers and compare them with the correct answers.
              </p>
            )}
            {reviewQuestions.length === 0 ? (
              <p className="empty-review">
                Question details are unavailable for this older submission.
              </p>
            ) : (
              <div className="review-question-list">
                {reviewQuestions.map((question, index) => {
                  const selectedIndex = receipt.answers[question.id];
                  const wasAnswered = typeof selectedIndex === 'number';
                  const isCorrect = selectedIndex === question.correctIndex;
                  const marks = Number(question.marks || 1);
                  return (
                    <article
                      className={`review-question-card ${
                        !wasAnswered ? 'unanswered' : isCorrect ? 'correct' : 'incorrect'
                      }`}
                      key={question.id}
                    >
                      <div className="review-question-header">
                        <strong>
                          Question {index + 1}: {question.question}
                        </strong>
                        <span
                          className={`pill pill-${!wasAnswered ? 'warn' : isCorrect ? 'success' : 'danger'}`}
                        >
                          {!wasAnswered ? 'Unanswered' : isCorrect ? 'Correct' : 'Incorrect'}
                        </span>
                      </div>
                      <p className="review-marks">
                        Marks: {isCorrect ? marks : 0} / {marks}
                      </p>
                      <div className="review-options">
                        {question.options.map((option, optionIndex) => {
                          const isSelected = selectedIndex === optionIndex;
                          const isAnswer = question.correctIndex === optionIndex;
                          const optionState = isAnswer
                            ? 'correct'
                            : isSelected
                              ? 'incorrect'
                              : '';
                          return (
                            <div
                              className={`review-option ${optionState}`}
                              key={`${question.id}-${optionIndex}`}
                            >
                              <span className="option-letter">
                                {String.fromCharCode(65 + optionIndex)}
                              </span>
                              <span className="option-text">{option}</span>
                              {isAnswer && (
                                <span className="review-option-label">
                                  {isSelected ? 'Your answer - Correct' : 'Correct answer'}
                                </span>
                              )}
                              {isSelected && !isAnswer && (
                                <span className="review-option-label">Your answer</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {!wasAnswered && (
                        <p className="review-unanswered">You did not answer this question.</p>
                      )}
                      {question.explanation && (
                        <p className="review-explanation">
                          <strong>Explanation:</strong> {question.explanation}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {!reviewOnly && (
            <div className="receipt-meta-grid">
              <div>
                <span className="muted">Student</span>
                <p>
                  {receipt.studentName} (<code>{receipt.studentId}</code>)
                </p>
              </div>
              <div>
                <span className="muted">Subject & Exam</span>
                <p>
                  {receipt.subject} - {receipt.quizTitle}
                </p>
              </div>
              <div>
                <span className="muted">Submitted At</span>
                <p>{new Date(receipt.submittedAt).toLocaleString()}</p>
              </div>
              <div>
                <span className="muted">Security Violations Logged</span>
                <p>{receipt.violations?.length || 0} event(s)</p>
              </div>
            </div>
          )}

          {!reviewOnly && receipt.violations && receipt.violations.length > 0 && (
            <div className="violation-log-box">
              <h4>Security Audit Trail</h4>
              <ul>
                {receipt.violations.map((v, i) => (
                  <li key={`${v.timestamp}-${i}`}>
                    <span className="mono">
                      {new Date(v.timestamp).toLocaleTimeString()}
                    </span>{' '}
                    - <strong>{v.type}</strong>: {v.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!reviewOnly && (
            <div className="receipt-footer">
              <Lock size={16} />
              <span>
                Your submission is locked. Re-attempts for{' '}
                <strong>{receipt.studentEmail || receipt.studentId}</strong> are blocked.
              </span>
            </div>
          )}
          <div className="row-actions" style={{ marginTop: '1rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStage('hub');
                setReceipt(null);
                setReviewOnly(false);
              }}
            >
              Back to My Exam Hub
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'active' && selectedQuiz) {
    const currentQ = examQuestions[currentIndex];
    const answeredCount = Object.keys(answers).length;
    const isLowTime = remainingSeconds <= 60;

    return (
      <div className="exam-fullscreen-container no-select">
        {privacyShieldReason && (
          <div className="privacy-shield">
            <EyeOff size={48} />
            <h2>Screen Protected</h2>
            <p>{privacyShieldReason}</p>
          </div>
        )}

        {!isFullscreen && !privacyShieldReason && (
          <div className="privacy-shield">
            <Maximize2 size={48} />
            <h2>Fullscreen Required</h2>
            <p>Submitting your examination...</p>
          </div>
        )}

        <header className="exam-topbar">
          <div className="exam-topbar-left">
            <span className="subject-tag">{selectedQuiz.subject}</span>
            <div>
              <h1>{selectedQuiz.title}</h1>
              <p className="muted-light">Anti-Theft Lock Active</p>
            </div>
          </div>

          <div className="exam-topbar-right">
            <div className={`timer-pill ${isLowTime ? 'timer-danger' : ''}`}>
              <Clock size={18} />
              <span className="mono">{formatCountdown(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={() => void performSubmission('manual_submit')}
            >
              <ShieldCheck size={17} />
              {submitting ? 'Submitting...' : 'Submit Exam'}
            </button>
          </div>
        </header>

        {warningBanner && (
          <div className="exam-warning-toast">
            <ShieldAlert size={18} />
            <span>{warningBanner}</span>
          </div>
        )}

        <main className="exam-workspace">
          <section className="question-stage card">
            {currentQ && (
              <>
                <div className="question-meta">
                  <span className="pill pill-info">
                    Question {currentIndex + 1} of {examQuestions.length}
                  </span>
                  <span className="pill pill-marks">
                    {currentQ.marks} {currentQ.marks === 1 ? 'Mark' : 'Marks'}
                  </span>
                </div>

                <h2 className="question-prompt">{currentQ.question}</h2>

                <div className="options-list">
                  {currentQ.options.map((opt, optIdx) => {
                    const isSelected = answers[currentQ.id] === optIdx;
                    const letter = String.fromCharCode(65 + optIdx);
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        className={`option-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSelectOption(currentQ.id, optIdx)}
                      >
                        <span className="option-letter">{letter}</span>
                        <span className="option-text">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="question-nav-footer">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  >
                    <ArrowLeft size={16} />
                    Previous
                  </button>

                  {typeof answers[currentQ.id] === 'number' && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => handleClearAnswer(currentQ.id)}
                    >
                      Clear answer
                    </button>
                  )}

                  {currentIndex < examQuestions.length - 1 ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() =>
                        setCurrentIndex((i) =>
                          Math.min(examQuestions.length - 1, i + 1)
                        )
                      }
                    >
                      Next
                      <ArrowRight size={16} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={submitting}
                      onClick={() => void performSubmission('manual_submit')}
                    >
                      <CheckCircle2 size={16} />
                      Finish & Submit Once
                    </button>
                  )}
                </div>
              </>
            )}
          </section>

          <aside className="exam-sidebar card">
            <div className="sidebar-section">
              <h3>Question Navigator</h3>
              <p className="muted">
                Answered {answeredCount} of {examQuestions.length}
              </p>
              <div className="navigator-grid">
                {examQuestions.map((q, idx) => {
                  const answered = typeof answers[q.id] === 'number';
                  const current = idx === currentIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`nav-dot ${current ? 'current' : ''} ${answered ? 'answered' : ''}`}
                      onClick={() => setCurrentIndex(idx)}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sidebar-section proctor-rules">
              <h4>
                <ShieldAlert size={16} /> Active Protection
              </h4>
              <ul>
                <li>Fullscreen locked - exiting auto-submits</li>
                <li>Window/tab switching auto-submits</li>
                <li>Screenshots, copy, right-click & print blocked</li>
                <li>Submit-Once enforced in Firebase RTDB</li>
              </ul>
              {violations.length > 0 && (
                <p className="violation-count">
                  {violations.length} blocked action(s) logged
                </p>
              )}
            </div>
          </aside>
        </main>
      </div>
    );
  }

  if (stage === 'hub') {
    return (
      <div className="portal-shell">
        <div className="card hub-card">
          <div className="card-head">
            <div>
              <h2>My Exam Hub</h2>
              <p className="muted">
                Signed in as <strong>{user.displayName || user.email}</strong> -{' '}
                <code>{user.email}</code>
              </p>
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={loadingQuizzes || activeQuizzes.length === 0}
                onClick={() => {
                  setReviewOnly(false);
                  setStage('select');
                }}
              >
                <Maximize2 size={15} />
                Take an Exam
              </button>
            </div>
          </div>

          {dbError && (
            <div className="alert alert-danger">
              <AlertTriangle size={16} />
              <span>{dbError}</span>
            </div>
          )}

          <section aria-labelledby="hub-exams-heading">
            <h3 id="hub-exams-heading">Available Exams</h3>
            <section className="exam-finder" aria-label="Search available exams">
              <div className="exam-finder-header">
                <div>
                  <span className="exam-finder-eyebrow">Exam library</span>
                  <h3 className="exam-finder-title">Find an exam</h3>
                </div>
                <span className="exam-finder-count">
                  {loadingQuizzes
                    ? 'Loading'
                    : `${hubMatchingQuizzes.length} of ${activeQuizzes.length}`}
                </span>
              </div>
              <div className="exam-search-control">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  value={hubExamSearch}
                  onChange={(e) => setHubExamSearch(e.target.value)}
                  placeholder="Search by subject or exam name"
                  aria-label="Search available exams by subject or exam name"
                  autoComplete="off"
                />
                {hubExamSearch && (
                  <button
                    type="button"
                    className="exam-search-clear"
                    aria-label="Clear available exams search"
                    onClick={() => setHubExamSearch('')}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="exam-search-hint">
                Search active exams by subject or exam title.
              </p>
            </section>
            {loadingQuizzes ? (
              <div className="empty-state">
                <Sparkles size={22} />
                <p>Loading available exams...</p>
              </div>
            ) : activeQuizzes.length === 0 ? (
              <div className="empty-state">
                <Lock size={22} />
                <p className="muted">No active exams are available right now.</p>
              </div>
            ) : hubMatchingQuizzes.length === 0 ? (
              <div className="exam-search-empty">
                <h3>No matching exams</h3>
                <p className="muted">Try another subject or exam title.</p>
              </div>
            ) : (
              <div className="hub-exam-list">
                {hubMatchingQuizzes.map((quiz) => (
                  <button
                    key={quiz.id}
                    type="button"
                    className="hub-exam-option"
                    onClick={() => {
                      setSelectedQuizId(quiz.id);
                      setExamSearchQuery('');
                      setReviewOnly(false);
                      setStage('select');
                    }}
                  >
                    <span className="hub-exam-info">
                      <span className="hub-exam-subject">{quiz.subject}</span>
                      <strong className="hub-exam-title">{quiz.title}</strong>
                      <span className="hub-exam-meta">
                        {quiz.questions.length} questions · {quiz.totalMarks} marks ·{' '}
                        {quiz.timerMinutes} min
                      </span>
                    </span>
                    <span className="hub-exam-action">
                      Take exam <ArrowRight size={16} aria-hidden="true" />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <h3>My Results</h3>
          {!resultsLoading && myResults.length > 0 && (
            <section className="exam-finder" aria-label="Search your exam results">
              <div className="exam-finder-header">
                <div>
                  <span className="exam-finder-eyebrow">My exam results</span>
                  <h3 className="exam-finder-title">Find by subject or exam</h3>
                </div>
                <span className="exam-finder-count">
                  {filteredMyResults.length} of {myResults.length} results
                </span>
              </div>
              <div className="exam-search-control">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  value={myResultsSearch}
                  onChange={(e) => setMyResultsSearch(e.target.value)}
                  placeholder="Search by subject or exam name"
                  aria-label="Search results by subject or exam name"
                  autoComplete="off"
                />
                {myResultsSearch && (
                  <button
                    type="button"
                    className="exam-search-clear"
                    aria-label="Clear results search"
                    onClick={() => setMyResultsSearch('')}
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
          {resultsLoading ? (
            <div className="empty-state">
              <Sparkles size={22} />
              <p>Loading your results...</p>
            </div>
          ) : myResults.length === 0 ? (
            <div className="empty-state">
              <CheckCircle2 size={22} />
              <p className="muted">No results yet - take your first exam.</p>
            </div>
          ) : filteredMyResults.length === 0 ? (
            <div className="empty-state">
              <Search size={22} />
              <p className="muted">
                No exam results match "{myResultsSearch}".
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Score</th>
                    <th>%</th>
                    <th>Time</th>
                    <th>Trigger</th>
                    <th>Violations</th>
                    <th>Submitted</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMyResults.map((s) => {
                    const badge = reasonBadgeLabel(s.reason);
                    return (
                      <tr key={`${s.quizId}-${s.id}`}>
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
                          <span className={`pill pill-${badge.tone}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td>{s.violations?.length || 0}</td>
                        <td>{new Date(s.submittedAt).toLocaleString()}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setReceipt(s);
                              setReviewOnly(true);
                              setStage('submitted');
                            }}
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="portal-shell">
      <section className="card checkin-card">
          <h2>Student Check-In</h2>
          <p className="muted">
            Select your active exam and verify your identity to begin.
          </p>

          {dbError && (
            <div className="alert alert-danger">
              <AlertTriangle size={18} />
              <span>{dbError}</span>
            </div>
          )}

          {loadingQuizzes ? (
            <div className="empty-state">
              <Sparkles size={24} />
              <p>Loading active exams from Firebase Realtime Database...</p>
            </div>
          ) : activeQuizzes.length === 0 ? (
            <div className="empty-state">
              <Lock size={28} />
              <h3>No Active Exams Available</h3>
              <p className="muted">
                Ask your teacher or admin to upload a JSON quiz and activate it in
                the Teacher Studio.
              </p>
            </div>
          ) : (
            <form onSubmit={handleStartExam} className="checkin-form">
              <section className="exam-finder" aria-label="Find an exam">
                <div className="exam-finder-header">
                  <div>
                    <span className="exam-finder-eyebrow">Exam library</span>
                    <h3 className="exam-finder-title">Find your exam</h3>
                  </div>
                  <span className="exam-finder-count">
                    {matchingQuizzes.length}{' '}
                    {matchingQuizzes.length === 1 ? 'exam' : 'exams'}
                  </span>
                </div>
                <div className="exam-search-control">
                  <Search size={18} aria-hidden="true" />
                  <input
                    type="search"
                    value={examSearchQuery}
                    onChange={(e) => setExamSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.preventDefault();
                    }}
                    placeholder="Search by subject or exam name"
                    aria-label="Search active exams by subject or exam name"
                    autoComplete="off"
                  />
                  {examSearchQuery && (
                    <button
                      type="button"
                      className="exam-search-clear"
                      aria-label="Clear exam search"
                      onClick={() => setExamSearchQuery('')}
                    >
                      <X size={17} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="exam-search-hint">
                  Search using a subject or exam title.
                </p>
              </section>

              {matchingQuizzes.length === 0 ? (
                <div className="exam-search-empty">
                  <h3>No matching exams</h3>
                  <p className="muted">Try another subject or exam title.</p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setExamSearchQuery('')}
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <>
                  <label className="field">
                    <span>Select Examination</span>
                    <select
                      value={selectedQuiz?.id || ''}
                      onChange={(e) => setSelectedQuizId(e.target.value)}
                    >
                      {quizzesBySubject.map(([subject, subjectQuizzes]) => (
                        <optgroup key={subject} label={subject}>
                          {subjectQuizzes.map((quiz) => (
                            <option key={quiz.id} value={quiz.id}>
                              {quiz.title} - {quiz.questions.length} Qs -
                              {quiz.totalMarks} Marks - {quiz.timerMinutes}m{' '}
                              {quiz.timerSeconds > 0 ? `${quiz.timerSeconds}s` : ''}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>

                  {selectedQuiz && (
                    <div className="quiz-summary-strip">
                      <div>
                        <small>Subject</small>
                        <strong>{selectedQuiz.subject}</strong>
                      </div>
                      <div>
                        <small>Questions</small>
                        <strong>{selectedQuiz.questions.length}</strong>
                      </div>
                      <div>
                        <small>Total Marks</small>
                        <strong>{selectedQuiz.totalMarks}</strong>
                      </div>
                      <div>
                        <small>Timer</small>
                        <strong>
                          {selectedQuiz.timerMinutes}m{' '}
                          {selectedQuiz.timerSeconds > 0
                            ? `${selectedQuiz.timerSeconds}s`
                            : ''}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="quiz-identity-strip">
                    <span className="muted">Signed in as</span>
                    <strong>{user.displayName || user.email}</strong>
                    <code>{user.email}</code>
                  </div>

                  {selectedQuiz?.accessCode && (
                    <label className="field">
                      <span>Exam Access Code *</span>
                      <input
                        type="password"
                        required
                        placeholder="Enter instructor access code"
                        value={accessCodeInput}
                        onChange={(e) => setAccessCodeInput(e.target.value)}
                      />
                    </label>
                  )}

                  {gateError && (
                    <div className="alert alert-danger">
                      <AlertTriangle size={18} />
                      <span>{gateError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="btn btn-primary btn-lg"
                    disabled={startingExam || !selectedQuiz}
                  >
                    <Maximize2 size={18} />
                    {startingExam
                      ? 'Verifying & Entering Fullscreen...'
                      : 'Enter Fullscreen & Start Exam'}
                  </button>
                </>
              )}
            </form>
          )}
      </section>
    </div>
  );
};
