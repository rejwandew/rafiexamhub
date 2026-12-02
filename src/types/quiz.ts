export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  marks: number;
  explanation?: string;
}

export interface QuizDefinition {
  id: string;
  title: string;
  subject: string;
  timerMinutes: number;
  timerSeconds: number;
  totalMarks: number;
  isActive: boolean;
  accessCode?: string;
  strictWindowSwitch: boolean;
  strictScreenshotBlock: boolean;
  shuffleQuestions: boolean;
  createdAt: number;
  updatedAt: number;
  questions: QuizQuestion[];
}

export interface ViolationEvent {
  type:
    | 'fullscreen_exit'
    | 'window_blur'
    | 'tab_hidden'
    | 'screenshot_attempt'
    | 'devtools_attempt'
    | 'context_menu'
    | 'copy_paste';
  message: string;
  timestamp: number;
}

export type SubmissionReason =
  | 'manual_submit'
  | 'timer_expired'
  | 'fullscreen_exit'
  | 'window_switch'
  | 'screenshot_attempt';

export interface StudentSubmission {
  id: string;
  quizId: string;
  quizTitle: string;
  subject: string;
  studentName: string;
  studentId: string;
  studentEmail?: string;
  answers: Record<string, number>;
  reviewQuestions?: QuizQuestion[];
  score: number;
  totalMarks: number;
  correctCount: number;
  totalQuestions: number;
  percentage: number;
  startedAt: number;
  submittedAt: number;
  timeTakenSeconds: number;
  reason: SubmissionReason;
  violations: ViolationEvent[];
}

export interface ActiveAttempt {
  studentId: string;
  studentName: string;
  quizId: string;
  startedAt: number;
  status: 'in_progress' | 'submitted';
}

