import { describe, expect, it, vi } from 'vitest';
import type { NotionUsageClient } from '@/lib/usage-task';
import { reconcileUsageDue } from '@/lib/usage-task';
import { reconcileOpenUsageTasks } from '@/lib/usage-task-sync';

describe('reconcile usage due dates', () => {
  it('treats Melch.Cloud as the source of truth and skips a second write when the days match', () => {
    expect(reconcileUsageDue({
      usageEndDate: '2026-12-11',
      notionPageId: 'page-1',
      notionDue: '2026-12-11',
    })).toBe('unchanged');
    expect(reconcileUsageDue({
      usageEndDate: '2026-12-11T15:00:00.000Z',
      notionPageId: 'page-1',
      notionDue: '2026-12-11',
    })).toBe('unchanged');
    expect(reconcileUsageDue({
      usageEndDate: '2026-12-18',
      notionPageId: 'page-1',
      notionDue: '2026-12-11',
    })).toBe('update');
    expect(reconcileUsageDue({
      usageEndDate: '2026-12-11',
      notionPageId: null,
      notionDue: null,
    })).toBe('create');
    expect(reconcileUsageDue({
      usageEndDate: null,
      notionPageId: 'page-1',
      notionDue: '2026-12-11',
    })).toBe('skip');
    expect(reconcileUsageDue({
      usageEndDate: '',
      notionPageId: 'page-1',
      notionDue: '2026-12-01',
    })).toBe('skip');
  });

  it('patches Notion only when the due date differs', async () => {
    const updateDue = vi.fn(async () => undefined);
    const notion = {
      listClients: async () => [],
      createTask: async () => ({ id: 'page', url: 'https://www.notion.so/page' }),
      updateDue,
      readDue: async (pageId: string) => (pageId === 'page-match' ? '2026-12-11' : '2026-12-01'),
    } satisfies NotionUsageClient;
    const supabase = {
      from() {
        return {
          select() {
            return {
              not() {
                return {
                  not: async () => ({
                    data: [
                      { id: 'match', usage_end_date: '2026-12-11', notion_page_id: 'page-match' },
                      { id: 'drift', usage_end_date: '2026-12-18', notion_page_id: 'page-drift' },
                    ],
                    error: null,
                  }),
                };
              },
            };
          },
        };
      },
    };

    const result = await reconcileOpenUsageTasks(supabase, new Date('2026-12-04T12:00:00Z'), notion);
    expect(result.updated).toBe(1);
    expect(result.unchanged).toBe(1);
    expect(result.failed).toBe(0);
    expect(updateDue).toHaveBeenCalledTimes(1);
    expect(updateDue).toHaveBeenCalledWith('page-drift', '2026-12-18');
  });
});
