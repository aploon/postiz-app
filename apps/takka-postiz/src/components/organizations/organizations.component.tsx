'use client';

import React, { useCallback, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import useSWR, { useSWRConfig } from 'swr';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { deleteDialog } from '@gitroom/react/helpers/takka-postiz/delete.dialog';
import { TAKKATECH_ORG_NAME } from '@gitroom/takka-postiz/components/settings/teams.component';
import { useModals } from '@gitroom/takka-postiz/components/layout/new-modal';
import { Pagination } from '@gitroom/takka-postiz/components/media/media.component';
import dayjs from 'dayjs';
import clsx from 'clsx';

type OrganizationRow = {
  id: string;
  name: string;
  disabled: boolean;
  createdAt: string;
  usersCount: number;
  postRequestsCount: number;
  approvedCount: number;
  rejectedCount: number;
  scheduledCount: number;
  publishedCount: number;
};

const rowGridClass =
  'grid-cols-[minmax(180px,1.5fr)_110px_90px_100px_90px_100px_90px_110px_190px]';

const useOrganizations = (page: number) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch(`/organizations?page=${page + 1}`)).json();
  }, [fetch, page]);

  return useSWR<{
    results: OrganizationRow[];
    pages: number;
    total: number;
  }>(`takka-organizations-${page}`, load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    revalidateOnMount: true,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
  });
};

const OrganizationForm = ({ reload }: { reload: () => void }) => {
  const fetch = useFetch();
  const modal = useModals();
  const toaster = useToaster();
  const t = useT();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 3) {
      toaster.show(
        t(
          'organization_name_too_short',
          'The organization name must have at least 3 characters'
        ),
        'warning'
      );
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/organizations', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });

      if (!response.ok) {
        toaster.show(
          t('organization_create_failed', 'Failed to create organization'),
          'warning'
        );
        return;
      }

      toaster.show(
        t('organization_created', 'Organization created'),
        'success'
      );
      modal.closeAll();
      reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-[16px] p-[16px] pt-0 w-[420px] max-w-full">
      <div className="flex flex-col gap-[6px]">
        <label className="text-[12px] text-newTableText">
          {t('name', 'Name')}
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="bg-newBgColorInner h-[38px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor outline-none w-full"
        />
      </div>
      <div className="flex justify-end gap-[8px]">
        <Button type="button" secondary onClick={() => modal.closeAll()}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button type="button" onClick={submit} loading={saving}>
          {t('save', 'Save')}
        </Button>
      </div>
    </div>
  );
};

const DeleteOrganizationForm = ({
  org,
  reload,
}: {
  org: OrganizationRow;
  reload: () => void;
}) => {
  const fetch = useFetch();
  const modal = useModals();
  const toaster = useToaster();
  const t = useT();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const isConfirmed = name.trim() === org.name.trim();

  const submit = async () => {
    if (!isConfirmed) {
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/organizations/${org.id}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        toaster.show(
          t('organization_delete_failed', 'Failed to delete organization'),
          'warning'
        );
        return;
      }

      toaster.show(
        t('organization_deleted', 'Organization deleted'),
        'success'
      );
      modal.closeAll();
      reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-[16px]">
      <div>
        {t(
          'are_you_sure_delete_organization',
          'Permanently delete {{name}}? Its posts, channels, media, requests and all its data will be deleted and its members ({{users}}) will lose access. User accounts are kept. This cannot be undone.',
          {
            name: org.name,
            users: org.usersCount,
            interpolation: { escapeValue: false },
          }
        )}
      </div>
      <div className="flex flex-col gap-[6px]">
        <label className="text-[12px] text-newTableText">
          {t(
            'type_organization_name_to_confirm',
            'Type "{{name}}" to confirm the deletion',
            { name: org.name, interpolation: { escapeValue: false } }
          )}
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus={true}
          className="bg-newBgColorInner h-[38px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor outline-none w-full"
        />
      </div>
      <div className="flex justify-end gap-[8px]">
        <Button type="button" secondary onClick={() => modal.closeAll()}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button
          type="button"
          className="!bg-red-700"
          onClick={submit}
          loading={saving}
          disabled={!isConfirmed}
        >
          {t('delete_permanently', 'Delete permanently')}
        </Button>
      </div>
    </div>
  );
};

export const OrganizationsComponent = () => {
  const t = useT();
  const [page, setPage] = useState(0);
  const fetch = useFetch();
  const modal = useModals();
  const toaster = useToaster();
  const { mutate: globalMutate } = useSWRConfig();
  const { data, isLoading } = useOrganizations(page);
  const results = data?.results || [];

  const reload = useCallback(() => {
    globalMutate(
      (key) =>
        typeof key === 'string' && key.startsWith('takka-organizations-'),
      undefined
    );
    globalMutate('organizations');
  }, [globalMutate]);

  const addOrganization = useCallback(() => {
    modal.openModal({
      title: t('add_organization', 'Add an organization'),
      withCloseButton: true,
      children: <OrganizationForm reload={reload} />,
    });
  }, [modal, reload, t]);

  const toggleOrganization = useCallback(
    (org: OrganizationRow) => async () => {
      if (
        !(await deleteDialog(
          org.disabled
            ? t(
                'are_you_sure_enable_organization',
                'Enable {{name}}? Its members will be able to log in again. Its channels stay disabled until they are turned back on one by one.',
                { name: org.name, interpolation: { escapeValue: false } }
              )
            : t(
                'are_you_sure_disable_organization',
                'Disable {{name}}? Its members ({{users}}) will no longer be able to log in and its channels will be disabled. Posts due in the meantime will fail. Nothing is deleted.',
                {
                  name: org.name,
                  users: org.usersCount,
                  interpolation: { escapeValue: false },
                }
              ),
          t('yes_confirm', 'Yes, confirm!')
        ))
      ) {
        return;
      }

      const response = await fetch(`/organizations/${org.id}`, {
        method: 'PUT',
        body: JSON.stringify({ disabled: !org.disabled }),
      });
      toaster.show(
        response.ok
          ? t('organization_updated', 'Organization updated')
          : t('organization_update_failed', 'Failed to update organization'),
        response.ok ? 'success' : 'warning'
      );
      reload();
    },
    [fetch, reload, t, toaster]
  );

  const deleteOrganization = useCallback(
    (org: OrganizationRow) => () => {
      modal.openModal({
        title: t('delete_organization', 'Delete organization'),
        size: 480,
        maxSize: '100vw',
        withCloseButton: true,
        children: (
          <DeleteOrganizationForm
            org={org}
            reload={() => {
              if (results.length === 1 && page > 0) {
                setPage(page - 1);
              }
              reload();
            }}
          />
        ),
      });
    },
    [modal, page, reload, results.length, t]
  );

  return (
    <div className="bg-newBgColorInner flex-1 min-w-0 flex-col flex p-[12px] lg:p-[20px] gap-[16px]">
      <div className="flex flex-wrap items-center justify-between gap-[12px]">
        <div className="min-w-0">
          <h1 className="text-[24px] font-[600]">
            {t('organizations', 'Organizations')}
          </h1>
          <p className="text-newTableText text-[14px] mt-[4px]">
            {t(
              'organizations_admin_description',
              'Overview of all client organizations and their post request activity.'
            )}
          </p>
        </div>
        <Button onClick={addOrganization}>
          {t('add_organization', 'Add an organization')}
        </Button>
      </div>

      <div className="border border-newTableBorder rounded-[8px] overflow-hidden overflow-x-auto">
        {isLoading && (
          <div className="px-[16px] py-[20px] text-newTableText text-[14px]">
            {t('loading', 'Loading...')}
          </div>
        )}
        {!isLoading && !results.length && (
          <div className="px-[16px] py-[32px] text-center text-newTableText text-[14px]">
            {t('no_organizations', 'No organizations yet.')}
          </div>
        )}
        {!!results.length && (
          <div className="min-w-[1190px]">
            <div
              className={clsx(
                'grid gap-[12px] px-[16px] py-[14px] bg-newTableHeader border-b border-newTableBorder text-[13px] uppercase tracking-wide text-newTableText items-center',
                rowGridClass
              )}
            >
              <div>{t('name', 'Name')}</div>
              <div>{t('users', 'Users')}</div>
              <div>{t('requests', 'Requests')}</div>
              <div>{t('approved', 'Approved')}</div>
              <div>{t('rejected', 'Rejected')}</div>
              <div>{t('scheduled', 'Scheduled')}</div>
              <div>{t('published', 'Published')}</div>
              <div>{t('created', 'Created')}</div>
              <div className="text-end">{t('actions', 'Actions')}</div>
            </div>
            {results.map((org) => (
              <div
                key={org.id}
                className={clsx(
                  'grid gap-[12px] px-[16px] py-[16px] items-center border-b border-newTableBorder last:border-b-0 hover:bg-boxHover transition-colors',
                  rowGridClass
                )}
              >
                <div className="text-[16px] font-[500] truncate min-w-0">
                  {org.name}
                  {org.disabled && (
                    <span className="text-[12px] text-newTableText ms-[8px]">
                      ({t('disabled', 'Disabled')})
                    </span>
                  )}
                </div>
                <div className="text-[14px] text-newTableText">
                  {org.usersCount}
                </div>
                <div className="text-[14px] text-newTableText">
                  {org.postRequestsCount}
                </div>
                <div className="text-[14px] text-newTableText">
                  {org.approvedCount}
                </div>
                <div className="text-[14px] text-newTableText">
                  {org.rejectedCount}
                </div>
                <div className="text-[14px] text-newTableText">
                  {org.scheduledCount}
                </div>
                <div className="text-[14px] text-newTableText">
                  {org.publishedCount}
                </div>
                <div className="text-[14px] text-newTableText">
                  {dayjs(org.createdAt).format('MMM D, YYYY')}
                </div>
                <div className="flex justify-end gap-[8px]">
                  {org.name !== TAKKATECH_ORG_NAME && (
                    <>
                      <Button
                        className="!h-[28px] !px-[12px] border border-newTableBorder rounded-[4px] text-[12px]"
                        onClick={toggleOrganization(org)}
                        secondary={true}
                      >
                        {org.disabled
                          ? t('enable', 'Enable')
                          : t('disable', 'Disable')}
                      </Button>
                      <Button
                        className="!h-[28px] !px-[12px] !bg-red-500/15 !text-red-400 hover:!bg-red-500/25 rounded-[4px] text-[12px]"
                        onClick={deleteOrganization(org)}
                      >
                        {t('delete', 'Delete')}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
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
