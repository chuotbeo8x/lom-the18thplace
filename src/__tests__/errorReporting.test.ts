import { describe, expect, it } from 'vitest';
import { reportError, scrubBreadcrumb, scrubEvent, scrubText, scrubUrl, setReportingUser } from '../services/errorReporting';

describe('error reporting privacy', () => {
  it('masks e-mail addresses and Vietnamese phone numbers', () => {
    expect(scrubText('Khách lan.nguyen@example.com, 0987 100 037 / +84912345678')).toBe('Khách [email], [phone] / [phone]');
  });

  it('keeps only origin and path of URLs (Supabase filters can contain names)', () => {
    expect(scrubUrl('https://x.supabase.co/rest/v1/bookings?customer_name=eq.Tr%E1%BA%A7n#a')).toBe('https://x.supabase.co/rest/v1/bookings');
    expect(scrubUrl('/app?tab=bookings')).toBe('/app');
  });

  it('strips user details, request data and PII from messages', () => {
    const event = scrubEvent({
      message: 'Lỗi cho guest@example.com',
      user: { id: 'person-1', email: 'a@b.vn', username: 'Lan' },
      request: { url: 'https://app/x?phone=0987100037', cookies: 'sb=1', headers: { a: 'b' }, data: '{}', query_string: 'q' },
      exception: { values: [{ value: 'Booking for 0987100037 failed' }] },
    });
    expect(event).toEqual({
      message: 'Lỗi cho [email]',
      user: { id: 'person-1' },
      request: { url: 'https://app/x' },
      exception: { values: [{ value: 'Booking for [phone] failed' }] },
    });
  });

  it('drops console and DOM interaction breadcrumbs and cleans request URLs', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'ui.input', message: 'x' })).toBeNull();
    // A clicked calendar booking is serialised with its title, which holds the guest's name.
    expect(scrubBreadcrumb({ category: 'ui.click', message: 'main > button[title="Trần Thị Bích · Đã nhận phòng"]' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'fetch', data: { url: 'https://x/rest/v1/bookings?select=*' } }))
      .toEqual({ category: 'fetch', data: { url: 'https://x/rest/v1/bookings' } });
  });

  it('does nothing when no DSN is configured', () => {
    expect(() => { reportError(new Error('x')); setReportingUser({ id: 'p', roles: ['owner'] }); }).not.toThrow();
  });
});
