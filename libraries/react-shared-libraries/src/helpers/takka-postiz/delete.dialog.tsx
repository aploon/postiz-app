import i18next from '@gitroom/react/translation/i18next';
import { areYouSure } from '@gitroom/takka-postiz/components/layout/new-modal';

export const deleteDialog = async (
  message: string,
  confirmButton?: string,
  title?: string,
  cancelButton?: string,
  danger?: boolean
) => {
  const deleteLabel = i18next.t('yes_delete_it', 'Yes, delete it!');

  return areYouSure({
    title: title || i18next.t('are_you_sure', 'Are you sure?'),
    description: message,
    approveLabel: confirmButton || deleteLabel,
    cancelLabel: cancelButton || i18next.t('no_cancel', 'No, cancel!'),
    danger: danger ?? (!confirmButton || confirmButton === deleteLabel),
  });
};
