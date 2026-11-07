// Browser form validation speaks the browser's language ("Please fill out this field.").
// This replaces those messages with Vietnamese ones, per field, while keeping the native
// behaviour: the form is not submitted and the first invalid field is focused and named.

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Validity = Pick<ValidityState,
  'valueMissing' | 'typeMismatch' | 'patternMismatch' | 'tooShort' | 'tooLong' |
  'rangeUnderflow' | 'rangeOverflow' | 'stepMismatch' | 'badInput'>;

export interface FieldInfo {
  tagName: string;
  type?: string;
  minLength?: number;
  maxLength?: number;
  min?: string;
  max?: string;
}

/** The Vietnamese message for a field's first failing constraint, or '' when it is valid. */
export function vietnameseValidationMessage(validity: Validity, field: FieldInfo): string {
  const type = field.type ?? '';
  if (validity.valueMissing) {
    if (field.tagName === 'SELECT') return 'Vui lòng chọn một mục.';
    if (type === 'checkbox') return 'Vui lòng đánh dấu mục này.';
    return 'Vui lòng nhập thông tin này.';
  }
  if (validity.badInput) return type === 'number' ? 'Vui lòng nhập một số.' : 'Giá trị không hợp lệ.';
  if (validity.typeMismatch) {
    if (type === 'email') return 'Email không hợp lệ (ví dụ: ten@congty.vn).';
    if (type === 'url') return 'Đường dẫn không hợp lệ.';
    return 'Giá trị không đúng định dạng.';
  }
  if (validity.tooShort) return `Cần ít nhất ${field.minLength} ký tự.`;
  if (validity.tooLong) return `Tối đa ${field.maxLength} ký tự.`;
  if (validity.rangeUnderflow) return `Giá trị phải từ ${field.min} trở lên.`;
  if (validity.rangeOverflow) return `Giá trị tối đa là ${field.max}.`;
  if (validity.stepMismatch) return 'Giá trị không hợp lệ (sai bước nhảy).';
  if (validity.patternMismatch) return 'Giá trị không đúng định dạng yêu cầu.';
  return '';
}

const isField = (target: EventTarget | null): target is Field =>
  !!target && typeof (target as Field).setCustomValidity === 'function' && 'validity' in (target as Field);

/** Install once per document. Returns an uninstall function. */
export function installVietnameseValidation(doc: Document = document): () => void {
  const onInvalid = (event: Event) => {
    const field = event.target;
    if (!isField(field)) return;
    field.setCustomValidity('');
    const message = vietnameseValidationMessage(field.validity, {
      tagName: field.tagName,
      type: (field as HTMLInputElement).type,
      minLength: (field as HTMLInputElement).minLength,
      maxLength: (field as HTMLInputElement).maxLength,
      min: (field as HTMLInputElement).min,
      max: (field as HTMLInputElement).max,
    });
    if (message) field.setCustomValidity(message);
  };
  // A custom message makes the field invalid until cleared, so clear it on every edit.
  const onEdit = (event: Event) => { if (isField(event.target)) event.target.setCustomValidity(''); };
  doc.addEventListener('invalid', onInvalid, true);
  doc.addEventListener('input', onEdit, true);
  doc.addEventListener('change', onEdit, true);
  return () => {
    doc.removeEventListener('invalid', onInvalid, true);
    doc.removeEventListener('input', onEdit, true);
    doc.removeEventListener('change', onEdit, true);
  };
}
