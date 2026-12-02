import {
  get,
  onValue,
  ref,
  remove,
  runTransaction,
  set,
  update,
  type Unsubscribe,
} from 'firebase/database';
import { db } from './firebase';
import type {
  ActiveAttempt,
  QuizDefinition,
  StudentSubmission,
} from '../types/quiz';
import {
  removeNonEnglishCharacters,
  sanitizeQuizTextFields,
} from './quizJson';

export function sanitizeStudentKey(studentId: string): string {
  return studentId
    .trim()
    .toLowerCase()
    .replace(/[.#$\[\]/\s]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function localSubmissionKey(quizId: string, studentKey: string): string {
  return `shieldexam_sub_${quizId}_${studentKey}`;
}

export function getLocalSubmittedReceipt(
  quizId: string,
  studentId: string
): StudentSubmission | null {
  try {
    const key = sanitizeStudentKey(studentId);
    if (!key) return null;
    const raw = window.localStorage.getItem(localSubmissionKey(quizId, key));
    return raw ? sanitizeSubmissionText(JSON.parse(raw) as StudentSubmission) : null;
  } catch {
    return null;
  }
}

function saveLocalSubmittedReceipt(submission: StudentSubmission): void {
  try {
    const key = sanitizeStudentKey(submission.studentId);
    if (!key) return;
    window.localStorage.setItem(
      localSubmissionKey(submission.quizId, key),
      JSON.stringify(submission)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function clearLocalSubmittedReceipt(quizId: string, studentKey: string): void {
  try {
    window.localStorage.removeItem(localSubmissionKey(quizId, studentKey));
  } catch {
    // Ignore
  }
}

function sanitizeSubmissionText(submission: StudentSubmission): StudentSubmission {
  return {
    ...submission,
    quizTitle: removeNonEnglishCharacters(submission.quizTitle),
    subject: removeNonEnglishCharacters(submission.subject),
    reviewQuestions: submission.reviewQuestions?.map((question) => ({
      ...question,
      question: removeNonEnglishCharacters(question.question),
      options: question.options.map(removeNonEnglishCharacters),
      explanation:
        typeof question.explanation === 'string'
          ? removeNonEnglishCharacters(question.explanation)
          : undefined,
    })),
  };
}

export async function testRealtimeConnection(): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Connection timed out (8s). Check Realtime Database URL and rules.')), 8000)
    );
    await Promise.race([get(ref(db, 'quizzes')), timeout]);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Firebase Realtime Database.',
    };
  }
}

export function subscribeQuizzes(
  onData: (quizzes: QuizDefinition[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const quizzesRef = ref(db, 'quizzes');
  return onValue(
    quizzesRef,
    (snapshot) => {
      const val = snapshot.val() as Record<string, QuizDefinition> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.values(val)
        .filter((q) => q && Array.isArray(q.questions))
        .map(sanitizeQuizTextFields)
        .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
      onData(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function publishQuiz(quiz: QuizDefinition): Promise<void> {
  const quizRef = ref(db, `quizzes/${quiz.id}`);
  await set(quizRef, sanitizeQuizTextFields(quiz));
}

export async function toggleQuizActive(
  quizId: string,
  isActive: boolean
): Promise<void> {
  await update(ref(db, `quizzes/${quizId}`), {
    isActive,
    updatedAt: Date.now(),
  });
}

export async function deleteQuiz(quizId: string): Promise<void> {
  await remove(ref(db, `quizzes/${quizId}`));
}

export async function checkAlreadySubmittedOrAttempted(
  quizId: string,
  studentId: string
): Promise<{
  blocked: boolean;
  reason?: 'already_submitted' | 'attempt_locked';
  existingSubmission?: StudentSubmission;
}> {
  const key = sanitizeStudentKey(studentId);
  if (!key) {
    return { blocked: false };
  }

  const localReceipt = getLocalSubmittedReceipt(quizId, studentId);
  if (localReceipt) {
    return {
      blocked: true,
      reason: 'already_submitted',
      existingSubmission: localReceipt,
    };
  }

  const subSnap = await get(ref(db, `submissions/${quizId}/${key}`));
  if (subSnap.exists()) {
    const existing = sanitizeSubmissionText(subSnap.val() as StudentSubmission);
    saveLocalSubmittedReceipt(existing);
    return {
      blocked: true,
      reason: 'already_submitted',
      existingSubmission: existing,
    };
  }

  const attemptSnap = await get(ref(db, `attempts/${quizId}/${key}`));
  if (attemptSnap.exists()) {
    const attempt = attemptSnap.val() as ActiveAttempt;
    if (attempt.status === 'submitted' || attempt.status === 'in_progress') {
      return {
        blocked: true,
        reason: attempt.status === 'submitted' ? 'already_submitted' : 'attempt_locked',
      };
    }
  }

  return { blocked: false };
}

export async function startAndLockAttempt(
  quizId: string,
  studentId: string,
  studentName: string
): Promise<{ ok: boolean; error?: string }> {
  const key = sanitizeStudentKey(studentId);
  if (!key) {
    return { ok: false, error: 'Valid Student ID is required.' };
  }

  // Verify no existing submission first
  const check = await checkAlreadySubmittedOrAttempted(quizId, studentId);
  if (check.blocked) {
    return {
      ok: false,
      error:
        check.reason === 'already_submitted'
          ? 'You have already submitted this exam. Only one submission is permitted.'
          : 'An active or interrupted attempt already exists for this Student ID. Contact your instructor to reset.',
    };
  }

  const attemptRef = ref(db, `attempts/${quizId}/${key}`);
  const result = await runTransaction(attemptRef, (current) => {
    if (current !== null) {
      return; // Abort transaction if attempt already exists
    }
    const payload: ActiveAttempt = {
      studentId: studentId.trim(),
      studentName: studentName.trim(),
      quizId,
      startedAt: Date.now(),
      status: 'in_progress',
    };
    return payload;
  });

  if (!result.committed) {
    return {
      ok: false,
      error: 'Exam attempt is already locked for this Student ID.',
    };
  }

  return { ok: true };
}

export async function submitExamOnce(
  submission: Omit<StudentSubmission, 'id'>
): Promise<{
  committed: boolean;
  alreadySubmitted: boolean;
  submission: StudentSubmission;
}> {
  const key = sanitizeStudentKey(submission.studentId);
  const fullSubmission = sanitizeSubmissionText({
    ...submission,
    id: key,
  });

  const subRef = ref(db, `submissions/${submission.quizId}/${key}`);

  const tx = await runTransaction(subRef, (current) => {
    if (current !== null) {
      return; // Enforce strictly-once submission at RTDB level
    }
    return fullSubmission;
  });

  if (!tx.committed) {
    const existingSnap = await get(subRef);
    const existing = existingSnap.exists()
      ? sanitizeSubmissionText(existingSnap.val() as StudentSubmission)
      : fullSubmission;
    saveLocalSubmittedReceipt(existing);
    return {
      committed: false,
      alreadySubmitted: true,
      submission: existing,
    };
  }

  // Mark attempt as submitted
  try {
    await update(ref(db, `attempts/${submission.quizId}/${key}`), {
      status: 'submitted',
    });
  } catch {
    // Non-fatal if attempt node update fails
  }

  saveLocalSubmittedReceipt(fullSubmission);
  return {
    committed: true,
    alreadySubmitted: false,
    submission: fullSubmission,
  };
}

export function subscribeSubmissions(
  quizId: string,
  onData: (submissions: StudentSubmission[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const subRef = ref(db, `submissions/${quizId}`);
  return onValue(
    subRef,
    (snapshot) => {
      const val = snapshot.val() as Record<string, StudentSubmission> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.values(val).map(sanitizeSubmissionText).sort(
        (a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)
      );
      onData(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function resetStudentAttempt(
  quizId: string,
  studentIdOrKey: string
): Promise<void> {
  const key = sanitizeStudentKey(studentIdOrKey);
  await Promise.all([
    remove(ref(db, `submissions/${quizId}/${key}`)),
    remove(ref(db, `attempts/${quizId}/${key}`)),
  ]);
  clearLocalSubmittedReceipt(quizId, key);
}

export async function fetchAllSubmissions(): Promise<StudentSubmission[]> {
  const snap = await get(ref(db, 'submissions'));
  const val = snap.val() as Record<string, Record<string, StudentSubmission>> | null;
  if (!val) return [];
  const all: StudentSubmission[] = [];
  for (const quizId of Object.keys(val)) {
    for (const sub of Object.values(val[quizId] || {})) {
      if (sub && sub.quizId) all.push(sanitizeSubmissionText(sub));
    }
  }
  return all.sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));
}
