import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useExerciseList } from '@/features/exercises/hooks/useExerciseList';
import { exerciseService } from '@/features/exercises/services/exerciseService';
import type { ExerciseItem } from '@/features/exercises/types/exercise.types';

jest.mock('@/features/exercises/services/exerciseService', () => ({
  exerciseService: {
    getCachedSync: jest.fn(),
    hasFreshMemoryCache: jest.fn(),
    getAll: jest.fn(),
  },
}));

const MOCK_EXERCISES: ExerciseItem[] = [
  {
    id: '0001',
    name: 'barbell bench press',
    equipment: 'barbell',
    category: 'strength',
    primary_muscles: ['chest'],
    secondary_muscles: ['triceps', 'shoulders'],
    instructions: ['Lower bar to mid-chest and press up.'],
    images: [],
  },
  {
    id: '0002',
    name: 'dumbbell bicep curl',
    equipment: 'dumbbell',
    category: 'strength',
    primary_muscles: ['biceps'],
    secondary_muscles: ['forearms'],
    instructions: ['Curl dumbbells with controlled tempo.'],
    images: [],
  },
  {
    id: '0003',
    name: 'barbell back squat',
    equipment: 'barbell',
    category: 'strength',
    primary_muscles: ['quadriceps'],
    secondary_muscles: ['glutes', 'hamstrings'],
    instructions: ['Squat below parallel keeping chest up.'],
    images: [],
  },
];

describe('useExerciseList ViewModel Hook', () => {
  const mockedService = exerciseService as jest.Mocked<typeof exerciseService>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockedService.getCachedSync.mockReturnValue(MOCK_EXERCISES);
    mockedService.hasFreshMemoryCache.mockReturnValue(true);
    mockedService.getAll.mockResolvedValue(MOCK_EXERCISES);
  });

  it('adds and removes selected exercises in workout mode', async () => {
    const { result } = await renderHook(() => useExerciseList());

    await act(async () => {
      result.current.toggleSelectExercise('0001');
      result.current.toggleSelectExercise('0003');
    });

    expect(result.current.selectedIds).toEqual(['0001', '0003']);
    expect(result.current.selectedCount).toBe(2);

    await act(async () => {
      result.current.toggleSelectExercise('0001');
    });

    expect(result.current.selectedIds).toEqual(['0003']);
    expect(result.current.selectedCount).toBe(1);

    await act(async () => {
      result.current.clearSelected();
    });

    expect(result.current.selectedCount).toBe(0);
  });

  it('filters exercises by equipment, muscle group, and resets filters', async () => {
    const { result } = await renderHook(() => useExerciseList());

    expect(result.current.filteredExercises).toHaveLength(3);

    await act(async () => {
      result.current.setEquipmentFilter('barbell');
    });
    expect(result.current.filteredExercises).toHaveLength(2);

    await act(async () => {
      result.current.setMuscleFilter('chest');
    });
    expect(result.current.filteredExercises).toHaveLength(1);
    expect(result.current.filteredExercises[0].id).toBe('0001');

    await act(async () => {
      result.current.resetFilters();
    });
    expect(result.current.equipmentFilter).toBe('All');
    expect(result.current.muscleFilter).toBe('All');
    expect(result.current.filteredExercises).toHaveLength(3);
  });

  it('toggles alphabetical sort order and refreshes list from service', async () => {
    const { result } = await renderHook(() => useExerciseList());

    expect(result.current.filteredExercises[0].name).toBe('barbell back squat');

    await act(async () => {
      result.current.toggleSort();
    });

    expect(result.current.sortAsc).toBe(false);
    expect(result.current.filteredExercises[0].name).toBe('dumbbell bicep curl');

    await act(async () => {
      await result.current.refresh();
    });
    expect(mockedService.getAll).toHaveBeenCalledTimes(1);
  });

  it('captures error state on network failure when cache is empty (error path)', async () => {
    mockedService.getCachedSync.mockReturnValue([]);
    mockedService.hasFreshMemoryCache.mockReturnValue(false);
    mockedService.getAll.mockRejectedValueOnce(new Error('Network Error'));

    const { result } = await renderHook(() => useExerciseList());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBe('Network Error');
    expect(result.current.exercises).toHaveLength(0);
  });

  it('filters by searchQuery and fetches on mount when memory cache is stale', async () => {
    mockedService.getCachedSync.mockReturnValue([]);
    mockedService.hasFreshMemoryCache.mockReturnValue(false);
    mockedService.getAll.mockResolvedValue(MOCK_EXERCISES);

    const { result } = await renderHook(() => useExerciseList());

    await waitFor(() => {
      expect(result.current.exercises).toHaveLength(3);
    });

    await act(async () => {
      result.current.setSearchQuery('squat');
    });

    await waitFor(() => {
      expect(result.current.filteredExercises).toHaveLength(1);
    });
    expect(result.current.filteredExercises[0].id).toBe('0003');
  });
});
