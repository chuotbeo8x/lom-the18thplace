import { describe, expect, it } from 'vitest';
import { maintenanceIssueTitle, matchesRecordCode, shortCode } from '../services/displayCodes';
import { defaultStayWindow } from '../services/bookingDefaults';

describe('human-readable record codes', () => {
  const id = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
  it('shows the last six hex characters of a UUID, upper-cased', () => {
    expect(shortCode(id)).toBe('2C3301');
  });
  it('finds a record by its short code (with or without #) or full id', () => {
    expect(matchesRecordCode(id, '#2c3301')).toBe(true);
    expect(matchesRecordCode(id, '2C33')).toBe(true);
    expect(matchesRecordCode(id, '4f89-11d3')).toBe(true);
    expect(matchesRecordCode(id, 'ffffff')).toBe(false);
    expect(matchesRecordCode(id, '  ')).toBe(false);
  });
  it('titles a maintenance issue by its space, else its asset, never by its id', () => {
    const spaces = [{ id: 's1', name: 'Phòng 204' }];
    const assets = [{ id: 'a1', name: 'Điều hòa Daikin' }];
    expect(maintenanceIssueTitle({ spaceId: 's1', assetId: 'a1' }, spaces, assets)).toBe('Phòng 204');
    expect(maintenanceIssueTitle({ assetId: 'a1' }, spaces, assets)).toBe('Điều hòa Daikin');
    expect(maintenanceIssueTitle({}, spaces, assets)).toBe('Khu vực chung');
  });
});

describe('default booking stay', () => {
  const hanoi = { timezone: 'Asia/Ho_Chi_Minh', defaultCheckInTime: '14:00', defaultCheckOutTime: '12:00' };
  it("starts today at the Location's check-in time and ends next day at check-out", () => {
    expect(defaultStayWindow(hanoi, new Date('2026-11-06T02:30:00Z'))).toEqual({
      startDateTime: '2026-11-06T14:00', endDateTime: '2026-11-07T12:00',
    });
  });
  it('starts now when check-in time has already passed (walk-in), in the Location time zone', () => {
    // 20:45 in Hanoi is 13:45 UTC.
    expect(defaultStayWindow(hanoi, new Date('2026-11-06T13:45:00Z'))).toEqual({
      startDateTime: '2026-11-06T20:45', endDateTime: '2026-11-07T12:00',
    });
  });
  it('crosses month ends and falls back to 14:00/12:00 without Location settings', () => {
    expect(defaultStayWindow({ timezone: 'Asia/Ho_Chi_Minh' }, new Date('2026-11-30T00:00:00Z'))).toEqual({
      startDateTime: '2026-11-30T14:00', endDateTime: '2026-12-01T12:00',
    });
  });
});
