import { useCallback, useEffect, useState } from 'react';
import {
  assistantStorageService,
  SavedMealPlan,
} from '@/features/assistant/services/assistantStorageService';
import type { SuggestedMealPlan } from '@/features/assistant/types/assistant.types';

export function useSavedMealPlans() {
  const [savedMealPlans, setSavedMealPlans] = useState<SavedMealPlan[]>([]);

  const reloadMealPlans = useCallback(async () => {
    const plans = await assistantStorageService.getSavedMealPlans();
    setSavedMealPlans(plans);
  }, []);

  useEffect(() => {
    let active = true;
    assistantStorageService
      .getSavedMealPlans()
      .then((plans) => {
        if (active) setSavedMealPlans(plans);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const saveMealPlan = useCallback(async (mealPlan: SuggestedMealPlan) => {
    const saved = await assistantStorageService.saveMealPlan({
      title: mealPlan.title,
      subtitle: mealPlan.subtitle,
      items: mealPlan.items,
    });
    setSavedMealPlans((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
    return saved;
  }, []);

  const deleteMealPlan = useCallback(async (id: string) => {
    await assistantStorageService.deleteMealPlan(id);
    setSavedMealPlans((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const renameMealPlan = useCallback(async (id: string, title: string) => {
    setSavedMealPlans((prev) => prev.map((p) => (p.id === id ? { ...p, title } : p)));
    await assistantStorageService.updateMealPlanTitle(id, title);
  }, []);

  return { savedMealPlans, reloadMealPlans, saveMealPlan, deleteMealPlan, renameMealPlan };
}
