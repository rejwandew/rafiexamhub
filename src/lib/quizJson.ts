import type { QuizDefinition, QuizQuestion } from '../types/quiz';

export interface ParsedQuizDraft {
  title: string;
  subject: string;
  timerMinutes: number;
  timerSeconds: number;
  accessCode: string;
  strictWindowSwitch: boolean;
  strictScreenshotBlock: boolean;
  shuffleQuestions: boolean;
  questions: QuizQuestion[];
}

const allowedEnglishOrBanglaLetter = /^(?:[A-Za-z]|\p{Script=Bengali})$/u;
const textLettersAndMarks = /[\p{L}\p{M}]/gu;
const inheritedMark = /\p{Script=Inherited}/u;

export function keepEnglishAndBanglaText(value: string): string {
  return value
    .replace(
      textLettersAndMarks,
      (character) =>
        allowedEnglishOrBanglaLetter.test(character) || inheritedMark.test(character)
          ? character
          : ''
    )
    .trim();
}

export function sanitizeQuizTextFields(quiz: QuizDefinition): QuizDefinition {
  return {
    ...quiz,
    title: keepEnglishAndBanglaText(quiz.title),
    subject: keepEnglishAndBanglaText(quiz.subject),
    questions: quiz.questions.map((question) => ({
      ...question,
      question: keepEnglishAndBanglaText(question.question),
      options: question.options.map(keepEnglishAndBanglaText),
      explanation:
        typeof question.explanation === 'string'
          ? keepEnglishAndBanglaText(question.explanation)
          : undefined,
    })),
  };
}

export const SAMPLE_QUIZ_OBJECT = {
  title: 'Data Structures & Security Midterm',
  subject: 'Computer Science',
  timerMinutes: 15,
  timerSeconds: 0,
  accessCode: '',
  strictWindowSwitch: true,
  strictScreenshotBlock: true,
  shuffleQuestions: false,
  questions: [
    {
      id: 'q1',
      question: 'Which data structure operates strictly on a First-In, First-Out (FIFO) principle?',
      options: ['Stack', 'Queue', 'Binary Search Tree', 'Priority Heap'],
      correctIndex: 1,
      marks: 2,
      explanation: 'A queue inserts at the rear and removes from the front (FIFO).',
    },
    {
      id: 'q2',
      question: 'What is the average time complexity of searching a balanced binary search tree (AVL/Red-Black)?',
      options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
      correctIndex: 1,
      marks: 3,
      explanation: 'Balanced BSTs keep height logarithmic in the number of nodes.',
    },
    {
      id: 'q3',
      question: 'Which HTTP security header helps prevent clickjacking by disallowing iframe embedding?',
      options: ['Content-Type', 'X-Frame-Options', 'ETag', 'Accept-Encoding'],
      correctIndex: 1,
      marks: 5,
      explanation: 'X-Frame-Options: DENY or SAMEORIGIN protects against framing/clickjacking.',
    },
  ],
};

export function parseQuizJson(rawText: string): {
  draft?: ParsedQuizDraft;
  errors: string[];
} {
  const errors: string[] = [];
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      errors: [
        `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Could not parse JSON'}`,
      ],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { errors: ['Root JSON value must be an object containing quiz metadata and a "questions" array.'] };
  }

  const obj = parsed as Record<string, unknown>;

  const title = keepEnglishAndBanglaText(
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim()
      : 'Untitled Examination'
  ) || 'Untitled Examination';

  const subject = keepEnglishAndBanglaText(
    typeof obj.subject === 'string' && obj.subject.trim()
      ? obj.subject.trim()
      : 'General'
  ) || 'General';

  const rawMinutes =
    typeof obj.timerMinutes === 'number'
      ? obj.timerMinutes
      : typeof obj.durationMinutes === 'number'
        ? obj.durationMinutes
        : typeof obj.timer === 'number'
          ? obj.timer
          : 15;

  const rawSeconds =
    typeof obj.timerSeconds === 'number' ? obj.timerSeconds : 0;

  const timerMinutes = Math.max(0, Math.floor(Number.isFinite(rawMinutes) ? rawMinutes : 15));
  const timerSeconds = Math.max(0, Math.min(59, Math.floor(Number.isFinite(rawSeconds) ? rawSeconds : 0)));

  if (timerMinutes === 0 && timerSeconds === 0) {
    errors.push('Quiz timer must be greater than 0 seconds.');
  }

  const defaultMarks =
    typeof obj.defaultMarks === 'number' && obj.defaultMarks > 0
      ? obj.defaultMarks
      : typeof obj.marksPerQuestion === 'number' && obj.marksPerQuestion > 0
        ? obj.marksPerQuestion
        : 1;

  if (!Array.isArray(obj.questions) || obj.questions.length === 0) {
    errors.push('"questions" must be a non-empty array.');
    return { errors };
  }

  const questions: QuizQuestion[] = [];

  obj.questions.forEach((item, index) => {
    const label = `Question #${index + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${label}: must be an object.`);
      return;
    }

    const q = item as Record<string, unknown>;
    const prompt = keepEnglishAndBanglaText(
      typeof q.question === 'string'
        ? q.question.trim()
        : typeof q.text === 'string'
          ? q.text.trim()
          : typeof q.prompt === 'string'
            ? q.prompt.trim()
            : ''
    );

    if (!prompt) {
      errors.push(`${label}: missing "question" text.`);
    }

    const rawOptions = Array.isArray(q.options)
      ? q.options
      : Array.isArray(q.choices)
        ? q.choices
        : null;

    if (!rawOptions || rawOptions.length < 2) {
      errors.push(`${label}: "options" must be an array of at least 2 choices.`);
      return;
    }

    const options = rawOptions.map((opt) => keepEnglishAndBanglaText(String(opt)));
    if (options.some((opt) => !opt)) {
      errors.push(`${label}: options cannot contain empty strings.`);
    }

    let correctIndex = -1;
    if (typeof q.correctIndex === 'number' && Number.isInteger(q.correctIndex)) {
      correctIndex = q.correctIndex;
    } else if (typeof q.correctAnswer === 'number' && Number.isInteger(q.correctAnswer)) {
      correctIndex = q.correctAnswer;
    } else if (typeof q.correctAnswer === 'string') {
      const correctAnswer = keepEnglishAndBanglaText(q.correctAnswer).toLowerCase();
      correctIndex = options.findIndex(
        (opt) => opt.toLowerCase() === correctAnswer
      );
    } else if (typeof q.answer === 'string') {
      const answer = keepEnglishAndBanglaText(q.answer).toLowerCase();
      correctIndex = options.findIndex(
        (opt) => opt.toLowerCase() === answer
      );
    }

    if (correctIndex < 0 || correctIndex >= options.length) {
      errors.push(
        `${label}: "correctIndex" must be an integer between 0 and ${options.length - 1} (or "correctAnswer" matching an option).`
      );
    }

    const rawMarks =
      typeof q.marks === 'number'
        ? q.marks
        : typeof q.mark === 'number'
          ? q.mark
          : typeof q.points === 'number'
            ? q.points
            : defaultMarks;

    if (!Number.isFinite(rawMarks) || rawMarks <= 0) {
      errors.push(`${label}: "marks" must be a positive number.`);
    }

    questions.push({
      id:
        typeof q.id === 'string' || typeof q.id === 'number'
          ? String(q.id).trim() || `q_${index + 1}`
          : `q_${index + 1}`,
      question: prompt,
      options,
      correctIndex: Math.max(0, correctIndex),
      marks: Number.isFinite(rawMarks) && rawMarks > 0 ? Number(rawMarks) : 1,
      explanation:
        typeof q.explanation === 'string'
          ? keepEnglishAndBanglaText(q.explanation)
          : undefined,
    });
  });

  if (errors.length > 0) {
    return { errors };
  }

  return {
    errors: [],
    draft: {
      title,
      subject,
      timerMinutes,
      timerSeconds,
      accessCode: typeof obj.accessCode === 'string' ? obj.accessCode.trim() : '',
      strictWindowSwitch: obj.strictWindowSwitch !== false,
      strictScreenshotBlock: obj.strictScreenshotBlock !== false,
      shuffleQuestions: obj.shuffleQuestions === true,
      questions,
    },
  };
}

export function buildQuizDefinition(
  draft: ParsedQuizDraft,
  existingId?: string,
  isActive = true
): QuizDefinition {
  const now = Date.now();
  const totalMarks = draft.questions.reduce((sum, q) => sum + Number(q.marks || 0), 0);
  const slug = draft.subject
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const id = existingId || `${slug || 'quiz'}-${now.toString(36)}`;

  return {
    id,
    title: draft.title.trim() || 'Untitled Examination',
    subject: draft.subject.trim() || 'General',
    timerMinutes: Math.max(0, Math.floor(draft.timerMinutes)),
    timerSeconds: Math.max(0, Math.min(59, Math.floor(draft.timerSeconds))),
    totalMarks: Number(totalMarks.toFixed(2)),
    isActive,
    accessCode: draft.accessCode.trim(),
    strictWindowSwitch: draft.strictWindowSwitch,
    strictScreenshotBlock: draft.strictScreenshotBlock,
    shuffleQuestions: draft.shuffleQuestions,
    createdAt: now,
    updatedAt: now,
    questions: draft.questions.map((q, idx) => ({
      ...q,
      id: q.id || `q_${idx + 1}`,
      marks: Number(q.marks) > 0 ? Number(q.marks) : 1,
    })),
  };
}

export function downloadTemplateJson(): void {
  const blob = new Blob([JSON.stringify(SAMPLE_QUIZ_OBJECT, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'quiz-template.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
