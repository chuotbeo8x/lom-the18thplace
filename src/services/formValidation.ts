// Browser form validation speaks the browser's language ("Please fill out this field.").
// This replaces those messages with Vietnamese ones, per field, while keeping the native
// behaviour: the form is not submitted and the first invalid field is focused and named.

import { vi } from '../locales/vi';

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
    if (field.tagName === 'SELECT') return vi.formValidation.selectRequired;
    if (type === 'checkbox') return vi.formValidation.checkboxRequired;
    return vi.formValidation.required;
  }
  if (validity.badInput) return type === 'number' ? vi.formValidation.numberRequired : vi.formValidation.invalid;
  if (validity.typeMismatch) {
    if (type === 'email') return vi.formValidation.email;
    if (type === 'url') return vi.formValidation.url;
    return vi.formValidation.format;
  }
  if (validity.tooShort) return vi.formValidation.tooShort(field.minLength ?? 0);
  if (validity.tooLong) return vi.formValidation.tooLong(field.maxLength ?? 0);
  if (validity.rangeUnderflow) return vi.formValidation.rangeUnderflow(field.min ?? '');
  if (validity.rangeOverflow) return vi.formValidation.rangeOverflow(field.max ?? '');
  if (validity.stepMismatch) return vi.formValidation.step;
  if (validity.patternMismatch) return vi.formValidation.pattern;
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
