'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { toFailure } from '@/lib/api/errors';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

interface Values {
  name: string;
  categoryId: string;
}

const loadSkillRules = async () => (await import('./schemas')).skillSchema;
const loadCategoryRules = async () => (await import('./schemas')).categorySchema;

/** Adds, renames or proposes a skill or a category. Without `categories` it is for a category. */
export function NameForm({
  initial = { name: '', categoryId: '' },
  label,
  categories,
  submitLabel,
  conflict,
  onSave,
}: {
  initial?: Values;
  label: string;
  categories?: { id: string; name: string }[];
  submitLabel: string;
  conflict: string;
  onSave: (values: Values) => Promise<unknown>;
}) {
  const t = useTranslations('skills');
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm<Values>(
    categories ? loadSkillRules : loadCategoryRules,
    initial,
  );
  const submit = onSubmit(
    async (values) => {
      await onSave(values);
      form.reset();
    },
    (error) => (toFailure(error).status === 409 ? conflict : null),
  );
  return (
    <form noValidate onSubmit={submit} className="grid grid-cols-1 gap-4">
      {failure && <Notice tone="error" title={failure} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label={label}
          autoComplete="off"
          error={errorOf('name')}
          {...form.register('name')}
        />
        {categories && (
          <SelectField
            label={t('category')}
            error={errorOf('categoryId')}
            {...form.register('categoryId')}
          >
            <option value="">{t('chooseCategory')}</option>
            {categories.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      <Button type="submit" variant="secondary" isBusy={isSubmitting} className="w-fit">
        {submitLabel}
      </Button>
    </form>
  );
}
