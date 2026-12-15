'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import useSWR from 'swr';
import { useDebounce } from 'use-debounce';
import clsx from 'clsx';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/takka-postiz/delete.dialog';
import { useModals } from '@gitroom/takka-postiz/components/layout/new-modal';
import { useUser } from '@gitroom/takka-postiz/components/layout/user.context';
import { Pagination } from '@gitroom/takka-postiz/components/media/media.component';
import {
  AddMember,
  PendingInvitations,
  TAKKATECH_ORG_NAME,
  useRoleLabel,
  useTeamInviteOrganizations,
} from '@gitroom/takka-postiz/components/settings/teams.component';

type UserRow = {
  id: string;
  email: string;
  name: string | null;
  lastName: string | null;
  activated: boolean;
  isTakkaAdmin: boolean;
  organizations: Array<{
    id: string;
    role: 'USER' | 'ADMIN' | 'SUPERADMIN';
    disabled: boolean;
    organization: { id: string; name: string; disabled: boolean };
  }>;
};

const rowGridClass = 'grid-cols-[minmax(0,1.2fr)_minmax(0,1.5fr)_110px_190px]';

const useUsers = (page: number, search: string, organizationId: string) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page + 1) });
    if (search) {
      params.set('search', search);
    }
    if (organizationId) {
      params.set('organizationId', organizationId);
    }
    return (await fetch(`/admin/users?${params.toString()}`)).json();
  }, [fetch, page, search, organizationId]);

  return useSWR<{
    results: UserRow[];
    pages: number;
    total: number;
  }>(`takka-users-${page}-${search}-${organizationId}`, load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    revalidateOnMount: true,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
  });
};

export const UsersComponent = () => {
  const t = useT();
  const fetch = useFetch();
  const modals = useModals();
  const toaster = useToaster();
  const user = useUser();
  const roleLabel = useRoleLabel();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [debouncedSearch] = useDebounce(search, 300);

  useEffect(() => {
    setPage(0);
  }, [debouncedSearch, organizationId]);

  const { data, isLoading, mutate } = useUsers(
    page,
    debouncedSearch,
    organizationId
  );
  const { data: organizationsData } = useTeamInviteOrganizations(
    user?.isTakkaAdmin === true
  );
  const organizations = Array.isArray(organizationsData)
    ? organizationsData
    : [];
  const results = data?.results || [];

  const addMember = useCallback(() => {
    modals.openModal({
      classNames: {
        modal: 'bg-transparent text-textColor',
      },
      title: t('top_title_add_member', 'Add Member'),
      withCloseButton: true,
      children: (
        <AddMember
          isTakkaAdmin={true}
          inviterRole={user?.role || 'USER'}
          currentOrgId={user?.orgId || ''}
          organizations={organizations}
        />
      ),
    });
  }, [modals, organizations, t, user?.orgId, user?.role]);

  const toggleTakkaAdmin = useCallback(
    (row: UserRow) => async () => {
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_update_takka_admin',
            'Change the Takka admin status of {{email}}?',
            { email: row.email }
          ),
          t('yes_confirm', 'Yes, confirm!')
        ))
      ) {
        return;
      }

      const response = await fetch(`/admin/users/${row.id}/takka-admin`, {
        method: 'PUT',
        body: JSON.stringify({ isTakkaAdmin: !row.isTakkaAdmin }),
      });
      toaster.show(
        response.ok
          ? t('takka_admin_updated', 'Takka admin status updated')
          : t(
              'takka_admin_update_failed',
              'Failed to update Takka admin status'
            ),
        response.ok ? 'success' : 'warning'
      );
      mutate();
    },
    [fetch, mutate, t, toaster]
  );

  const canToggleTakkaAdmin = useCallback(
    (row: UserRow) =>
      row.id !== user?.id &&
      (row.isTakkaAdmin ||
        row.organizations.some(
          (p) => p.organization.name === TAKKATECH_ORG_NAME && !p.disabled
        )),
    [user?.id]
  );

  return (
    <div className="bg-newBgColorInner flex-1 min-w-0 flex-col flex p-[12px] lg:p-[20px] gap-[16px]">
      <div className="flex flex-wrap items-center justify-between gap-[12px]">
        <div className="min-w-0">
          <h1 className="text-[24px] font-[600]">{t('users', 'Users')}</h1>
          <p className="text-newTableText text-[14px] mt-[4px]">
            {t(
              'users_admin_description',
              'All users of the platform and their organizations.'
            )}
          </p>
        </div>
        <Button onClick={addMember}>
          {t('top_title_add_member', 'Add Member')}
        </Button>
      </div>

      <div className="flex flex-wrap gap-[12px] items-end bg-newBgColorInner border border-newTableBorder rounded-[8px] p-[12px]">
        <div className="flex flex-col gap-[6px] flex-1 min-w-[200px]">
          <div className="text-[12px] text-newTableText">
            {t('search', 'Search')}
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search_users', 'Search by name or email')}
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
            <option value="">
              {t('all_organizations', 'All organizations')}
            </option>
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="border border-newTableBorder rounded-[8px] overflow-hidden overflow-x-auto">
        {isLoading && (
          <div className="px-[16px] py-[20px] text-newTableText text-[14px]">
            {t('loading', 'Loading...')}
          </div>
        )}
        {!isLoading && !results.length && (
          <div className="px-[16px] py-[32px] text-center text-newTableText text-[14px]">
            {t('no_users', 'No users found.')}
          </div>
        )}
        {!!results.length && (
          <div className="min-w-[900px]">
            <div
              className={clsx(
                'grid gap-[12px] px-[16px] py-[14px] bg-newTableHeader border-b border-newTableBorder text-[13px] uppercase tracking-wide text-newTableText items-center',
                rowGridClass
              )}
            >
              <div>{t('user', 'User')}</div>
              <div>{t('organizations', 'Organizations')}</div>
              <div>{t('status', 'Status')}</div>
              <div className="text-end">{t('actions', 'Actions')}</div>
            </div>
            {results.map((row) => (
              <div
                key={row.id}
                className={clsx(
                  'grid gap-[12px] px-[16px] py-[16px] items-center border-b border-newTableBorder last:border-b-0 hover:bg-boxHover transition-colors',
                  rowGridClass
                )}
              >
                <div className="min-w-0">
                  <div className="text-[16px] font-[500] truncate">
                    {[row.name, row.lastName].filter(Boolean).join(' ') ||
                      row.email}
                  </div>
                  <div className="text-[12px] text-newTableText truncate">
                    {row.email}
                  </div>
                  {row.isTakkaAdmin && (
                    <div className="text-[12px] mt-[2px]">
                      {t('takka_admin', 'Takka admin')}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-[6px] text-[12px]">
                  {!row.organizations.length && (
                    <span className="text-newTableText">
                      {t('no_organization', 'No organization')}
                    </span>
                  )}
                  {row.organizations.map((p) => (
                    <span
                      key={p.id}
                      className={clsx(
                        'px-[8px] py-[2px] rounded-[4px] border border-newTableBorder',
                        (p.disabled || p.organization.disabled) && 'opacity-50'
                      )}
                    >
                      {p.organization.name} · {roleLabel(p.role)}
                      {(p.disabled || p.organization.disabled) &&
                        ` (${t('disabled', 'Disabled')})`}
                    </span>
                  ))}
                </div>
                <div className="text-[14px] text-newTableText">
                  {row.activated
                    ? t('active', 'Active')
                    : t('user_not_activated', 'Not activated')}
                </div>
                <div className="flex justify-end">
                  {canToggleTakkaAdmin(row) && (
                    <Button
                      className="!h-[28px] !px-[12px] border border-newTableBorder rounded-[4px] text-[12px]"
                      onClick={toggleTakkaAdmin(row)}
                      secondary={true}
                    >
                      {row.isTakkaAdmin
                        ? t('remove_takka_admin', 'Remove Takka admin')
                        : t('make_takka_admin_action', 'Make Takka admin')}
                    </Button>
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

      <PendingInvitations />
    </div>
  );
};
