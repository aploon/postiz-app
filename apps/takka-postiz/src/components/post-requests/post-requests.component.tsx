'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import useSWR from 'swr';
import { Button } from '@gitroom/react/form/button';
import { Input } from '@gitroom/react/form/input';
import { Textarea } from '@gitroom/react/form/textarea';
import { Select } from '@gitroom/react/form/select';
import { FormProvider, useForm } from 'react-hook-form';
import { useModals } from '@gitroom/takka-postiz/components/layout/new-modal';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/takka-postiz/delete.dialog';
import { useUser } from '@gitroom/takka-postiz/components/layout/user.context';
import { Pagination } from '@gitroom/takka-postiz/components/media/media.component';
import dayjs from 'dayjs';
import clsx from 'clsx';
import { useDebounce } from 'use-debounce';

type PostRequestDocument = {
  id: string;
  name?: string;
  originalName?: string;
  path: string;
};

type PostRequestItem = {
  id: string;
  title: string;
  description: string;
  link?: string | null;
  status: string;
  publishDate: string;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  createdBy?: { id: string; name?: string | null; email: string };
  organization?: { id: string; name: string };
  documents?: PostRequestDocument[];
};

type PostRequestFormValues = {
  title: string;
  description: string;
  publishDate: string;
  status: 'DRAFT' | 'REQUESTED';
  categoryId: string;
  documentIds: string[];
};

type PostRequestCategoryItem = {
  id: string;
  name: string;
};

const EDITABLE = ['DRAFT', 'REQUESTED'];
const ADMIN_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'PUBLISHED',
] as const;

const ADMIN_ACTIONS: { status: string; label: string; danger?: boolean }[] = [
  { status: 'APPROVED', label: 'Approve' },
  { status: 'REJECTED', label: 'Reject', danger: true },
  { status: 'SCHEDULED', label: 'Schedule' },
  { status: 'PUBLISHED', label: 'Publish' },
];

const getAdminActionsForStatus = (status: string) =>
  ADMIN_ACTIONS.filter((action) => {
    if (action.status === status) {
      return false;
    }
    if (status === 'SCHEDULED' && action.status === 'APPROVED') {
      return false;
    }
    if (action.status === 'PUBLISHED' && status !== 'SCHEDULED') {
      return false;
    }
    return true;
  });

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-newColColor text-newTableText',
  REQUESTED: 'bg-boxFocused text-textItemFocused',
  APPROVED: 'bg-[#612bd3]/15 text-[#612bd3]',
  REJECTED: 'bg-red-500/15 text-red-400',
  SCHEDULED: 'bg-[#612bd3]/10 text-textColor',
  PUBLISHED: 'bg-emerald-500/15 text-emerald-400',
};

const STATUS_LABEL_KEYS: Record<string, string> = {
  DRAFT: 'draft',
  REQUESTED: 'requested',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  SCHEDULED: 'scheduled',
  PUBLISHED: 'published',
};

const StatusBadge = ({ status }: { status: string }) => {
  const t = useT();
  const key = STATUS_LABEL_KEYS[status] || status.toLowerCase();
  return (
    <span
      className={clsx(
        'inline-flex items-center h-[28px] px-[12px] rounded-[6px] text-[12px] font-[600] tracking-wide uppercase whitespace-nowrap',
        STATUS_STYLES[status] || 'bg-newColColor text-newTableText'
      )}
    >
      {t(key, status)}
    </span>
  );
};

const ActionButton = ({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={clsx(
      'h-[36px] px-[14px] rounded-[8px] text-[13px] font-[500] border cursor-pointer transition-all whitespace-nowrap',
      danger
        ? 'border-transparent bg-red-500/15 text-red-400 hover:bg-red-500/25'
        : 'border-newTableBorder bg-newBgColorInner text-textColor hover:bg-boxHover'
    )}
  >
    {children}
  </button>
);

const usePostRequests = (
  page: number,
  filters: {
    search: string;
    organizationId: string;
    status: string;
    isTakkaAdmin: boolean;
  }
) => {
  const fetch = useFetch();
  const { search, organizationId, status, isTakkaAdmin } = filters;

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page + 1) });
    if (isTakkaAdmin) {
      if (search.trim()) {
        params.set('search', search.trim());
      }
      if (organizationId) {
        params.set('organizationId', organizationId);
      }
      if (status) {
        params.set('status', status);
      }
    }
    return (await fetch(`/post-requests?${params.toString()}`)).json();
  }, [fetch, page, search, organizationId, status, isTakkaAdmin]);

  return useSWR<{ results: PostRequestItem[]; pages: number; total: number }>(
    `post-requests-${page}-${isTakkaAdmin}-${search}-${organizationId}-${status}`,
    load,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      revalidateOnMount: true,
      refreshWhenHidden: false,
      refreshWhenOffline: false,
    }
  );
};

const usePostRequestOrganizations = (enabled: boolean) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/post-requests/organizations')).json();
  }, [fetch]);

  return useSWR<{ id: string; name: string }[]>(
    enabled ? 'post-requests-organizations' : null,
    load,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      revalidateOnMount: true,
      refreshWhenHidden: false,
      refreshWhenOffline: false,
    }
  );
};

const usePostRequestCategories = (enabled: boolean) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/post-request-categories')).json();
  }, [fetch]);

  return useSWR<PostRequestCategoryItem[]>(
    enabled ? 'post-request-categories-select' : null,
    load,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      revalidateOnMount: true,
      refreshWhenHidden: false,
      refreshWhenOffline: false,
    }
  );
};

const PostRequestForm = ({
  data,
  reload,
}: {
  data?: PostRequestItem;
  reload: () => void;
}) => {
  const fetch = useFetch();
  const modal = useModals();
  const toaster = useToaster();
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [existingDocuments, setExistingDocuments] = useState<
    PostRequestDocument[]
  >(data?.documents || []);
  const [pendingFiles, setPendingFiles] = useState<
    { id: string; name: string; file: File }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const { data: categoriesData } = usePostRequestCategories(true);
  const categories = Array.isArray(categoriesData) ? categoriesData : [];

  const form = useForm<PostRequestFormValues>({
    defaultValues: {
      title: data?.title || '',
      description: data?.description || '',
      publishDate: data?.publishDate
        ? dayjs(data.publishDate).format('YYYY-MM-DDTHH:mm')
        : dayjs().add(1, 'day').format('YYYY-MM-DDTHH:mm'),
      status: (data?.status === 'REQUESTED' ? 'REQUESTED' : 'DRAFT') as
        | 'DRAFT'
        | 'REQUESTED',
      categoryId: data?.categoryId || data?.category?.id || '',
      documentIds: (data?.documents || []).map((d) => d.id),
    },
  });

  const selectFiles = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files || []);
      if (!files.length) {
        return;
      }

      setPendingFiles((prev) => [
        ...prev,
        ...files.map((file) => ({
          id: `${file.name}-${file.lastModified}-${file.size}-${prev.length}-${Math.random()}`,
          name: file.name,
          file,
        })),
      ]);

      event.target.value = '';
    },
    []
  );

  const removeExistingDocument = useCallback((id: string) => {
    setExistingDocuments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const removePendingFile = useCallback((id: string) => {
    setPendingFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const uploadFile = useCallback(
    async (file: File) => {
      const formData = new FormData();
      formData.append('file', file, file.name);
      const result = await (
        await fetch('/media/upload-simple', {
          method: 'POST',
          body: formData,
        })
      ).json();
      if (!result?.id) {
        throw new Error('Upload failed');
      }
      return result.id as string;
    },
    [fetch]
  );

  const submit = useCallback(
    async (values: PostRequestFormValues) => {
      setSaving(true);
      try {
        const uploadedIds: string[] = [];
        for (const pending of pendingFiles) {
          uploadedIds.push(await uploadFile(pending.file));
        }

        const documentIds = [
          ...existingDocuments.map((d) => d.id),
          ...uploadedIds,
        ];

        const response = await fetch(
          data?.id ? `/post-requests/${data.id}` : '/post-requests',
          {
            method: data?.id ? 'PUT' : 'POST',
            body: JSON.stringify({
              title: values.title,
              description: values.description,
              publishDate: dayjs(values.publishDate).toISOString(),
              status: values.status,
              categoryId: values.categoryId || null,
              documentIds,
            }),
          }
        );

        if (!response.ok) {
          toaster.show(
            t('post_request_save_failed', 'Failed to save post request'),
            'warning'
          );
          return;
        }

        toaster.show(t('post_request_saved', 'Post request saved'), 'success');
        reload();
        modal.closeAll();
      } catch {
        toaster.show(t('upload_failed', 'Upload failed'), 'warning');
      } finally {
        setSaving(false);
      }
    },
    [
      data?.id,
      existingDocuments,
      fetch,
      modal,
      pendingFiles,
      reload,
      t,
      toaster,
      uploadFile,
    ]
  );

  return (
    <FormProvider {...form}>
      <form
        onSubmit={form.handleSubmit(submit)}
        className="flex flex-col gap-[12px] p-[16px] pt-0 max-w-[600px]"
      >
        <Input name="title" label={t('title', 'Title')} />
        <Textarea
          name="description"
          label={t('description', 'Description')}
        />
        <Select name="categoryId" label={t('category', 'Category')}>
          <option value="">{t('no_category', 'No category')}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </Select>
        <Input
          name="publishDate"
          label={t('publish_date', 'Publish date')}
          type="datetime-local"
        />
        <Select name="status" label={t('status', 'Status')}>
          <option value="DRAFT">{t('draft', 'Draft')}</option>
          <option value="REQUESTED">{t('requested', 'Requested')}</option>
        </Select>

        <div className="flex flex-col gap-[8px]">
          <div className="text-[14px]">{t('documents', 'Documents')}</div>
          <label
            className="inline-flex items-center px-[12px] py-[8px] bg-newBgColorInner border border-newTableBorder rounded-[8px] text-[13px] cursor-pointer hover:bg-newTableHeader transition-colors w-full gap-[8px]"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-[18px] w-[18px] text-newTableText"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5-5m0 0l5 5m-5-5v12" />
            </svg>
            <span>{t('choose_files', 'Choose files')}</span>
            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              onChange={selectFiles}
            />
          </label>
    
          {existingDocuments.map((doc) => (
            <div
              key={doc.id}
              className="flex items-center justify-between gap-[8px] text-[13px]"
            >
              <a
                href={doc.path}
                target="_blank"
                rel="noreferrer"
                className="underline truncate"
              >
                {doc.originalName || doc.name || doc.path}
              </a>
              <Button
                type="button"
                className="!bg-red-700"
                onClick={() => removeExistingDocument(doc.id)}
              >
                {t('remove', 'Remove')}
              </Button>
            </div>
          ))}
          {pendingFiles.map((pending) => (
            <div
              key={pending.id}
              className="flex items-center justify-between gap-[8px] text-[13px]"
            >
              <div className="truncate">{pending.name}</div>
              <Button
                type="button"
                className="!bg-red-700"
                onClick={() => removePendingFile(pending.id)}
              >
                {t('remove', 'Remove')}
              </Button>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-[8px] mt-[8px]">
          <Button type="button" secondary onClick={() => modal.closeAll()}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button type="submit" loading={saving} disabled={saving}>
            {t('save', 'Save')}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
};

const PostRequestView = ({ data }: { data: PostRequestItem }) => {
  const t = useT();
  const modal = useModals();

  return (
    <div className="flex flex-col gap-[16px] p-[16px] pt-0 w-[560px] max-w-full">
      <div className="flex items-start justify-between gap-[12px]">
        <div className="flex flex-col gap-[6px] min-w-0">
          <div className="text-[18px] font-[600] truncate">{data.title}</div>
          <div className="text-[13px] text-newTableText">
            {dayjs(data.publishDate).format('MMM D, YYYY · HH:mm')}
            {data.organization ? ` · ${data.organization.name}` : ''}
            {data.createdBy
              ? ` · ${data.createdBy.name || data.createdBy.email}`
              : ''}
          </div>
        </div>
        <StatusBadge status={data.status} />
      </div>

      <div className="border border-newTableBorder rounded-[8px] bg-newTableHeader p-[16px]">
        <div className="text-[12px] uppercase tracking-wide text-newTableText mb-[8px]">
          {t('description', 'Description')}
        </div>
        <div className="text-[14px] whitespace-pre-wrap leading-[1.5]">
          {data.description}
        </div>
      </div>

      <div className="border border-newTableBorder rounded-[8px] bg-newTableHeader p-[16px]">
        <div className="text-[12px] uppercase tracking-wide text-newTableText mb-[8px]">
          {t('category', 'Category')}
        </div>
        <div className="text-[14px]">
          {data.category?.name || t('no_category', 'No category')}
        </div>
      </div>

      {data.link && (
        <div className="border border-newTableBorder rounded-[8px] bg-newTableHeader p-[16px]">
          <div className="text-[12px] uppercase tracking-wide text-newTableText mb-[8px]">
            {t('article_link', 'Article link')}
          </div>
          <a
            href={data.link}
            target="_blank"
            rel="noreferrer"
            className="text-[14px] underline break-all"
          >
            {data.link}
          </a>
        </div>
      )}

      <div className="border border-newTableBorder rounded-[8px] overflow-hidden">
        <div className="px-[16px] py-[10px] bg-newTableHeader border-b border-newTableBorder text-[12px] uppercase tracking-wide text-newTableText">
          {t('documents', 'Documents')}
          {!!data.documents?.length && (
            <span className="ms-[6px] opacity-70">({data.documents.length})</span>
          )}
        </div>
        <div className="p-[12px] flex flex-col gap-[8px]">
          {!data.documents?.length && (
            <div className="text-[13px] text-newTableText px-[4px]">
              {t('no_documents', 'No documents')}
            </div>
          )}
          {data.documents?.map((doc) => (
            <a
              key={doc.id}
              href={doc.path}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-[10px] px-[12px] py-[10px] rounded-[8px] border border-newTableBorder bg-newBgColorInner hover:bg-boxHover transition-all text-[13px]"
            >
              <span className="uppercase text-[10px] font-[600] text-newTableText tracking-wide shrink-0">
                {(doc.originalName || doc.name || doc.path).split('.').pop()}
              </span>
              <span className="truncate underline">
                {doc.originalName || doc.name || doc.path}
              </span>
            </a>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="button" secondary onClick={() => modal.closeAll()}>
          {t('close', 'Close')}
        </Button>
      </div>
    </div>
  );
};

const PublishPostRequestModal = ({
  data,
  reload,
}: {
  data: PostRequestItem;
  reload: () => void;
}) => {
  const fetch = useFetch();
  const modal = useModals();
  const toaster = useToaster();
  const t = useT();
  const [link, setLink] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmedLink = link.trim();
    if (!trimmedLink) {
      toaster.show(
        t('article_link_required', 'Article link is required to publish'),
        'warning'
      );
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/post-requests/${data.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'PUBLISHED', link: trimmedLink }),
      });
      if (!response.ok) {
        toaster.show(
          t('post_request_status_failed', 'Failed to update status'),
          'warning'
        );
        return;
      }
      toaster.show(
        t('post_request_status_updated', 'Status updated'),
        'success'
      );
      modal.closeAll();
      reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-[16px] p-[16px] pt-0 w-[480px] max-w-full">
      <p className="text-[14px] text-newTableText">
        {t(
          'publish_post_request_description',
          'Enter the published article URL to mark this request as published.'
        )}
      </p>
      <div className="flex flex-col gap-[6px]">
        <label className="text-[12px] text-newTableText">
          {t('article_link', 'Article link')}
        </label>
        <input
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://..."
          className="bg-newBgColorInner h-[38px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor outline-none w-full"
        />
      </div>
      <div className="flex justify-end gap-[8px]">
        <Button type="button" secondary onClick={() => modal.closeAll()}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button type="button" onClick={submit} loading={saving}>
          {t('publish', 'Publish')}
        </Button>
      </div>
    </div>
  );
};

export const PostRequestsComponent = () => {
  const t = useT();
  const modal = useModals();
  const toaster = useToaster();
  const fetch = useFetch();
  const user = useUser();
  const isTakkaAdmin = !!user?.isTakkaAdmin;
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [debouncedSearch] = useDebounce(search, 300);

  useEffect(() => {
    setPage(0);
  }, [debouncedSearch, organizationId, statusFilter]);

  const { data, mutate, isLoading } = usePostRequests(page, {
    search: debouncedSearch,
    organizationId,
    status: statusFilter,
    isTakkaAdmin,
  });
  const { data: organizationsData } = usePostRequestOrganizations(isTakkaAdmin);
  const organizations = Array.isArray(organizationsData) ? organizationsData : [];
  const results = data?.results || [];

  const openForm = useCallback(
    (item?: PostRequestItem) => () => {
      modal.openModal({
        title: item
          ? t('edit_post_request', 'Edit post request')
          : t('new_post_request', 'New post request'),
        withCloseButton: true,
        children: <PostRequestForm data={item} reload={mutate} />,
      });
    },
    [modal, mutate, t]
  );

  const openView = useCallback(
    (item: PostRequestItem) => () => {
      modal.openModal({
        title: t('view_post_request', 'View post request'),
        withCloseButton: true,
        children: <PostRequestView data={item} />,
      });
    },
    [modal, t]
  );

  const openPublish = useCallback(
    (item: PostRequestItem) => () => {
      modal.openModal({
        title: t('publish_post_request', 'Publish post request'),
        withCloseButton: true,
        children: <PublishPostRequestModal data={item} reload={mutate} />,
      });
    },
    [modal, mutate, t]
  );

  const remove = useCallback(
    (item: PostRequestItem) => async () => {
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_you_want_to_delete_this_post_request',
            'Are you sure you want to delete this post request?'
          )
        ))
      ) {
        return;
      }

      const response = await fetch(`/post-requests/${item.id}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        toaster.show(
          t('post_request_delete_failed', 'Failed to delete post request'),
          'warning'
        );
        return;
      }
      toaster.show(t('post_request_deleted', 'Post request deleted'), 'success');
      mutate();
    },
    [fetch, mutate, t, toaster]
  );

  const requestItem = useCallback(
    (item: PostRequestItem) => async () => {
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_you_want_to_submit_this_post_request',
            'Submit this post request? Status will change to REQUESTED.'
          ),
          t('yes_submit_it', 'Yes, submit it!')
        ))
      ) {
        return;
      }

      const response = await fetch(`/post-requests/${item.id}/request`, {
        method: 'POST',
      });
      if (!response.ok) {
        toaster.show(
          t('post_request_submit_failed', 'Failed to submit post request'),
          'warning'
        );
        return;
      }
      toaster.show(
        t('post_request_submitted', 'Post request submitted'),
        'success'
      );
      mutate();
    },
    [fetch, mutate, t, toaster]
  );

  const changeStatus = useCallback(
    (item: PostRequestItem, status: string) => async () => {
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_you_want_to_change_status',
            'Change status to {{status}}?',
            {
              status: t(
                STATUS_LABEL_KEYS[status] || status.toLowerCase(),
                status
              ),
            }
          ),
          t('yes_confirm', 'Yes, confirm!')
        ))
      ) {
        return;
      }

      const response = await fetch(`/post-requests/${item.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        toaster.show(
          t('post_request_status_failed', 'Failed to update status'),
          'warning'
        );
        return;
      }
      toaster.show(
        t('post_request_status_updated', 'Status updated'),
        'success'
      );
      mutate();
    },
    [fetch, mutate, t, toaster]
  );

  const showCreator = useMemo(
    () =>
      isTakkaAdmin ||
      user?.role === 'ADMIN' ||
      user?.role === 'SUPERADMIN',
    [isTakkaAdmin, user?.role]
  );

  const rowGridClass = useMemo(() => {
    if (isTakkaAdmin) {
      // `auto` peut faire varier la taille de la colonne "Actions" selon le contenu
      // (header vs lignes), ce qui désaligne visuellement les colonnes.
      return 'min-w-[980px] grid-cols-[minmax(0,1.4fr)_120px_110px_130px_minmax(0,1fr)_300px]';
    }
    if (showCreator) {
      return 'min-w-[900px] grid-cols-[minmax(0,1.5fr)_110px_130px_minmax(0,1fr)_300px]';
    }
    return 'min-w-[780px] grid-cols-[minmax(0,1.5fr)_110px_130px_300px]';
  }, [isTakkaAdmin, showCreator]);

  return (
    <div className="bg-newBgColorInner flex-1 min-w-0 flex-col flex p-[12px] lg:p-[20px] gap-[16px]">
      <div className="flex flex-wrap items-center justify-between gap-[12px]">
        <div className="min-w-0">
          <h1 className="text-[24px] font-[600]">
            {t('post_requests', 'Post Requests')}
          </h1>
          <p className="text-newTableText text-[14px] mt-[4px]">
            {isTakkaAdmin
              ? t(
                  'post_requests_admin_description',
                  'Review and update post requests across organizations.'
                )
              : t(
                  'post_requests_description',
                  'Create and manage content requests for your organization.'
                )}
          </p>
        </div>
        {!isTakkaAdmin && (
          <Button onClick={openForm()}>
            {t('new_post_request', 'New post request')}
          </Button>
        )}
      </div>

      {isTakkaAdmin && (
        <div className="flex flex-wrap gap-[12px] items-end bg-newBgColorInner border border-newTableBorder rounded-[8px] p-[12px]">
          <div className="flex flex-col gap-[6px] flex-1 min-w-[200px]">
            <div className="text-[12px] text-newTableText">
              {t('search', 'Search')}
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('search_post_requests', 'Search by title or description')}
              className="bg-newBgColorInner h-[38px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor outline-none"
            />
          </div>
          <div className="flex flex-col gap-[6px] min-w-[180px]">
            <div className="text-[12px] text-newTableText">
              {t('organization', 'Organization')}
            </div>
            <select
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              className="bg-newBgColorInner h-[38px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor outline-none"
            >
              <option value="">{t('all_organizations', 'All organizations')}</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-[6px] min-w-[160px]">
            <div className="text-[12px] text-newTableText">
              {t('status', 'Status')}
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-newBgColorInner h-[38px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor outline-none"
            >
              <option value="">{t('all_statuses', 'All statuses')}</option>
              {ADMIN_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t(STATUS_LABEL_KEYS[status], status)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="border border-newTableBorder rounded-[8px] overflow-hidden overflow-x-auto">
        {isLoading && (
          <div className="px-[16px] py-[20px] text-newTableText text-[14px]">
            {t('loading', 'Loading...')}
          </div>
        )}
        {!isLoading && !results.length && (
          <div className="px-[16px] py-[32px] text-center text-newTableText text-[14px]">
            {t('no_post_requests', 'No post requests yet.')}
          </div>
        )}
        {!!results.length && (
          <>
            <div
              className={clsx(
                'grid gap-[12px] px-[16px] py-[14px] bg-newTableHeader border-b border-newTableBorder text-[13px] uppercase tracking-wide text-newTableText items-center',
                rowGridClass
              )}
            >
              <div>{t('title', 'Title')}</div>
              {isTakkaAdmin && (
                <div className="min-w-0">
                  {t('organization', 'Organization')}
                </div>
              )}
              <div>{t('status', 'Status')}</div>
              <div>{t('publish_date', 'Publish date')}</div>
              {showCreator && (
                <div className="min-w-0">{t('created_by', 'Created by')}</div>
              )}
              <div className="text-end">{t('actions', 'Actions')}</div>
            </div>
            {results.map((item) => {
              const canEdit = !isTakkaAdmin && EDITABLE.includes(item.status);
              const showAdminActions =
                isTakkaAdmin &&
                ['REQUESTED', 'APPROVED', 'SCHEDULED'].includes(item.status);
              return (
                <div
                  key={item.id}
                  className={clsx(
                    'grid gap-[12px] px-[16px] py-[16px] items-center border-b border-newTableBorder last:border-b-0 hover:bg-boxHover transition-colors',
                    rowGridClass
                  )}
                >
                  <div className="min-w-0">
                    <div className="text-[16px] font-[500] truncate">
                      {item.title}
                    </div>
                    {item.category?.name && (
                      <div className="text-[12px] text-newTableText mt-[2px] truncate">
                        {item.category.name}
                      </div>
                    )}
                  </div>
                  {isTakkaAdmin && (
                    <div className="text-[14px] truncate text-newTableText min-w-0">
                      {item.organization?.name || '-'}
                    </div>
                  )}
                  <div>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="text-[14px] text-newTableText">
                    {dayjs(item.publishDate).format('MMM D, YYYY')}
                    <div className="text-[12px]">
                      {dayjs(item.publishDate).format('HH:mm')}
                    </div>
                  </div>
                  {showCreator && (
                    <div className="text-[14px] truncate text-newTableText min-w-0">
                      {item.createdBy?.name || item.createdBy?.email || '-'}
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-[8px] flex-wrap">
                    <ActionButton onClick={openView(item)}>
                      {t('view', 'View')}
                    </ActionButton>
                    {showAdminActions &&
                      getAdminActionsForStatus(item.status).map((action) => (
                        <ActionButton
                          key={action.status}
                          danger={action.danger}
                          onClick={
                            action.status === 'PUBLISHED'
                              ? openPublish(item)
                              : changeStatus(item, action.status)
                          }
                        >
                          {t(
                            action.label.toLowerCase(),
                            action.label
                          )}
                        </ActionButton>
                      ))}
                    {canEdit && (
                      <ActionButton onClick={openForm(item)}>
                        {t('edit', 'Edit')}
                      </ActionButton>
                    )}
                    {item.status === 'DRAFT' && !isTakkaAdmin && (
                      <ActionButton onClick={requestItem(item)}>
                        <span className="flex items-center gap-[6px]">
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            fill="currentColor"
                            className="bi bi-send"
                            viewBox="0 0 16 16"
                          >
                            <path d="M15.854.146a.5.5 0 0 1 .11.54l-5.819 14.547a.75.75 0 0 1-1.329.124l-3.178-4.995L.643 7.184a.75.75 0 0 1 .124-1.33L15.314.037a.5.5 0 0 1 .54.11ZM6.636 10.07l2.761 4.338L14.13 2.576zm6.787-8.201L1.591 6.602l4.339 2.76z" />
                          </svg>
                          {t('request', 'Request')}
                        </span>
                      </ActionButton>
                    )}
                    {canEdit && (
                      <ActionButton danger onClick={remove(item)}>
                        {t('delete', 'Delete')}
                      </ActionButton>
                    )}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      {(data?.pages || 0) > 1 && (
        <Pagination
          current={page}
          totalPages={data?.pages || 1}
          setPage={setPage}
        />
      )}
    </div>
  );
};
