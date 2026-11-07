import { describe, expect, it } from 'vitest';
import { vietnameseValidationMessage } from '../services/formValidation';

const ok = {
  valueMissing: false, typeMismatch: false, patternMismatch: false, tooShort: false, tooLong: false,
  rangeUnderflow: false, rangeOverflow: false, stepMismatch: false, badInput: false,
};

describe('Vietnamese form validation messages', () => {
  it('names the problem in Vietnamese for each constraint', () => {
    expect(vietnameseValidationMessage({ ...ok, valueMissing: true }, { tagName: 'INPUT', type: 'text' })).toBe('Vui lòng nhập thông tin này.');
    expect(vietnameseValidationMessage({ ...ok, valueMissing: true }, { tagName: 'SELECT' })).toBe('Vui lòng chọn một mục.');
    expect(vietnameseValidationMessage({ ...ok, typeMismatch: true }, { tagName: 'INPUT', type: 'email' })).toMatch(/^Email không hợp lệ/);
    expect(vietnameseValidationMessage({ ...ok, tooShort: true }, { tagName: 'INPUT', type: 'password', minLength: 12 })).toBe('Cần ít nhất 12 ký tự.');
    expect(vietnameseValidationMessage({ ...ok, rangeUnderflow: true }, { tagName: 'INPUT', type: 'number', min: '1' })).toBe('Giá trị phải từ 1 trở lên.');
    expect(vietnameseValidationMessage({ ...ok, badInput: true }, { tagName: 'INPUT', type: 'number' })).toBe('Vui lòng nhập một số.');
  });

  it('returns no message for a valid field', () => {
    expect(vietnameseValidationMessage(ok, { tagName: 'INPUT', type: 'text' })).toBe('');
  });
});
