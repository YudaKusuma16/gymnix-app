export interface SetRecord {
  setNumber: number;
  prev: string;
  weight: string;
  reps: string;
  completed: boolean;
}

export interface NextExerciseItem {
  id: number;
  name: string;
  target: string;
  setsCount: string;
  note: string;
}

export interface WorkoutSessionSummary {
  id?: string;
  title?: string;
  durationSeconds: number;
  totalVolumeKg?: number;
  completedSetsCount: number;
  finishedAt?: string;
}

export interface WorkoutRoutineExercise {
  id?: string;
  name: string;
  imageUrl?: string | null;
}

export interface WorkoutRoutineItem {
  id: string;
  title: string;
  defaultExercises: string[];
  isCustom?: boolean;
}

export type CustomSplitItem = WorkoutRoutineItem;

export interface LocalWorkoutSessionRow {
  id: string;
  user_id: string;
  title: string | null;
  started_at: string;
  completed_at: string | null;
  duration_seconds: number;
  total_volume_kg: number;
  status: 'in_progress' | 'completed' | 'cancelled';
  sync_status: 'pending' | 'synced' | 'failed';
  updated_at: string;
}

export interface ExerciseHistorySet {
  setNumber: number;
  weightKg: number;
  reps: number;
  completed: boolean;
  e1rm: number;
}

export interface ExerciseHistorySession {
  sessionId: string;
  sessionTitle: string;
  dateIso: string;
  dateLabel: string;
  bestE1rm: number;
  sets: ExerciseHistorySet[];
}

export interface ExerciseHistoryStats {
  bestE1rmKg: number | null;
  heaviestKg: number | null;
  workoutsCount: number;
  lastDoneLabel: string;
  sessions: ExerciseHistorySession[];
}
