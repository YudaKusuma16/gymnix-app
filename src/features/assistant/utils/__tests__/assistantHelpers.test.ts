import {
  createMessageId,
  getCurrentTime,
  withTimeout,
} from '@/features/assistant/utils/assistantHelpers';

describe('assistantHelpers', () => {
  it('generates unique message IDs with msg_ prefix', () => {
    const id1 = createMessageId();
    const id2 = createMessageId();
    expect(id1).toMatch(/^msg_\d+_\d+$/);
    expect(id2).not.toBe(id1);
  });

  it('formats current time as HH:MM', () => {
    expect(getCurrentTime()).toMatch(/^\d{2}:\d{2}$/);
  });

  it('resolves with value when promise settles before timeout, or fallback on timeout/reject', async () => {
    await expect(withTimeout(Promise.resolve('ok'), 200, 'fallback')).resolves.toBe('ok');
    await expect(withTimeout(Promise.reject(new Error('fail')), 200, 'fallback')).resolves.toBe(
      'fallback'
    );

    const slow = new Promise<string>((resolve) => setTimeout(() => resolve('late'), 200));
    await expect(withTimeout(slow, 10, 'fallback')).resolves.toBe('fallback');
  });
});
