/**
 * Workout Service Facade — composes activeSessionService, workoutHistoryService, and routineService.
 */

import {
  activeSessionService,
  claimLegacyLocalSessionsForUser,
  resolveActiveUserId,
} from '@/features/workout/services/activeSessionService';
import { createRoutineService } from '@/features/workout/services/routineService';
import { createWorkoutHistoryService } from '@/features/workout/services/workoutHistoryService';
import { GUEST_USER_ID } from '@/features/workout/services/workoutSyncHelpers';

export { GUEST_USER_ID };
export type {
  CustomSplitItem,
  ExerciseHistorySession,
  ExerciseHistorySet,
  ExerciseHistoryStats,
  LocalWorkoutSessionRow,
  WorkoutRoutineExercise,
  WorkoutRoutineItem,
} from '@/features/workout/types/workout.types';

const routineService = createRoutineService(resolveActiveUserId);
const historyService = createWorkoutHistoryService(
  resolveActiveUserId,
  claimLegacyLocalSessionsForUser
);

export const workoutService = {
  ...activeSessionService,
  ...historyService,
  ...routineService,
};
