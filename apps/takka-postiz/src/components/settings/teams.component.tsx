'use client';

import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import useSWR, { useSWRConfig } from 'swr';
import React, { useCallback, useEffect, useMemo } from 'react';
import { useUser } from '@gitroom/takka-postiz/components/layout/user.context';
import { useModals } from '@gitroom/takka-postiz/components/layout/new-modal';
import { Input } from '@gitroom/react/form/input';
import { useForm, FormProvider, useWatch } from 'react-hook-form';
import { Select } from '@gitroom/react/form/select';
import { Checkbox } from '@gitroom/react/form/checkbox';
import { classValidatorResolver } from '@hookform/resolvers/class-validator';
import { AddTeamMemberDto } from '@gitroom/nestjs-libraries/dtos/settings/add.team.member.dto';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { deleteDialog } from '@gitroom/react/helpers/takka-postiz/delete.dialog';
import copy from 'copy-to-clipboard';
import dayjs from 'dayjs';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const TAKKATECH_ORG_NAME = 'Takkatech';
const NEW_ORG_VALUE = 'new';

type TeamRole = 'USER' | 'ADMIN' | 'SUPERADMIN';

type Invitation = {
  id: string;
  email: string | null;
  role: TeamRole;
  makeTakkaAdmin: boolean;
  expiresAt: string;
  organization: { id: string; name: string };
  invitedBy: { email: string };
};

const getLevel = (role: TeamRole) =>
  role === 'USER' ? 0 : role === 'ADMIN' ? 1 : 2;

export const useRoleLabel = () => {
  const t = useT();
  return useCallback(
    (role: TeamRole) =>
      role === 'USER'
        ? t('user', 'User')
        : role === 'ADMIN'
        ? t('admin', 'Admin')
        : t('super_admin', 'Super Admin'),
    [t]
  );
};

const useInvitations = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/settings/team/invitations')).json();
  }, [fetch]);

  return useSWR<Invitation[]>('team-invitations', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    revalidateOnMount: true,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
  });
};

export const useTeamInviteOrganizations = (enabled: boolean) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/settings/team/organizations')).json() as Promise<
      Array<{ id: string; name: string }>
    >;
  }, [fetch]);

  return useSWR<Array<{ id: string; name: string }>>(
    enabled ? 'team-invite-organizations' : null,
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

export const AddMember = ({
  isTakkaAdmin,
  inviterRole,
  currentOrgId,
  organizations,
}: {
  isTakkaAdmin: boolean;
  inviterRole: 'USER' | 'ADMIN' | 'SUPERADMIN';
  currentOrgId: string;
  organizations: Array<{ id: string; name: string }>;
}) => {
  const modals = useModals();
  const fetch = useFetch();
  const toast = useToaster();
  const t = useT();
  const { mutate } = useSWRConfig();
  const resolver = useMemo(() => {
    return classValidatorResolver(AddTeamMemberDto);
  }, []);
  const form = useForm({
    values: {
      email: '',
      role: '',
      sendEmail: true,
      makeTakkaAdmin: false,
      organizationId: currentOrgId,
      organizationName: '',
    },
    resolver,
    mode: 'onChange',
  });
  const sendEmail = useWatch({
    control: form.control,
    name: 'sendEmail',
  });
  const organizationId = useWatch({
    control: form.control,
    name: 'organizationId',
  });
  const makeTakkaAdmin = useWatch({
    control: form.control,
    name: 'makeTakkaAdmin',
  });

  const roleOptions = useMemo(() => {
    const options = [
      { name: t('user', 'User'), value: 'USER' },
      { name: t('admin', 'Admin'), value: 'ADMIN' },
    ];

    if (inviterRole === 'SUPERADMIN' || isTakkaAdmin) {
      options.push({
        name: t('super_admin', 'Super Admin'),
        value: 'SUPERADMIN',
      });
    }

    return options;
  }, [inviterRole, isTakkaAdmin, t]);

  const selectedOrganization = useMemo(() => {
    if (!isTakkaAdmin || organizationId === NEW_ORG_VALUE) {
      return null;
    }

    return organizations.find((org) => org.id === organizationId);
  }, [isTakkaAdmin, organizationId, organizations]);

  const showMakeTakkaAdmin =
    isTakkaAdmin &&
    organizationId !== NEW_ORG_VALUE &&
    selectedOrganization?.name === TAKKATECH_ORG_NAME;

  useEffect(() => {
    if (makeTakkaAdmin) {
      form.setValue('role', 'ADMIN');
    }
  }, [form, makeTakkaAdmin]);

  const submit = useCallback(
    async (values: {
      email: string;
      role: string;
      sendEmail: boolean;
      makeTakkaAdmin: boolean;
      organizationId?: string;
      organizationName?: string;
    }) => {
      const payload: Record<string, unknown> = {
        email: values.email,
        role: values.role,
        sendEmail: values.sendEmail,
      };

      if (values.makeTakkaAdmin) {
        payload.makeTakkaAdmin = true;
      }

      if (isTakkaAdmin && values.organizationId) {
        payload.organizationId = values.organizationId;
        if (values.organizationId === NEW_ORG_VALUE && values.organizationName) {
          payload.organizationName = values.organizationName;
        }
      }

      const response = await fetch('/settings/team', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const message = await response.text();
        toast.show(message || t('invitation_failed', 'Invitation failed'), 'warning');
        return;
      }

      const { url } = await response.json();
      if (values.sendEmail) {
        modals.closeAll();
        toast.show(t('invitation_link_sent', 'Invitation link sent'));
        await mutate('team-invitations');
        return;
      }
      copy(url);
      await mutate('team-invitations');
      modals.closeAll();
      toast.show(t('link_copied_to_clipboard', 'Link copied to clipboard'));
    },
    [fetch, isTakkaAdmin, modals, mutate, t, toast]
  );

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(submit)}>
        <div className="relative flex gap-[10px] flex-col flex-1 p-[16px] pt-0">
          {isTakkaAdmin && (
            <>
              <Select
                label={t('organization', 'Organization')}
                name="organizationId"
              >
                <option value="">{t('select_organization', 'Select organization')}</option>
                <option value={NEW_ORG_VALUE}>
                  {t('new_organization', 'New organization')}
                </option>
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </Select>
              {organizationId === NEW_ORG_VALUE && (
                <Input
                  label={t('organization_name', 'Organization name')}
                  placeholder={t('enter_organization_name', 'Enter organization name')}
                  name="organizationName"
                />
              )}
            </>
          )}

          {sendEmail && (
            <Input
              label="Email"
              placeholder={t('enter_email', 'Enter email')}
              name="email"
            />
          )}

          {!makeTakkaAdmin && (
            <Select label="Role" name="role">
              <option value="">{t('select_role', 'Select Role')}</option>
              {roleOptions.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.name}
                </option>
              ))}
            </Select>
          )}

          {showMakeTakkaAdmin && (
            <div className="flex gap-[5px] items-center">
              <Checkbox name="makeTakkaAdmin" />
              <div>{t('make_takka_admin', 'Make as takka admin')}</div>
            </div>
          )}

          <div className="flex gap-[5px]">
            <div>
              <Checkbox name="sendEmail" />
            </div>
            <div>
              {t('send_invitation_via_email', 'Send invitation via email?')}
            </div>
          </div>
          <Button type="submit" className="mt-[18px]">
            {sendEmail ? t('send_invitation_link', 'Send Invitation Link') : t('copy_link', 'Copy Link')}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
};

export const TeamsComponent = () => {
  const fetch = useFetch();
  const user = useUser();
  const modals = useModals();
  const t = useT();
  const isTakkaAdmin = user?.isTakkaAdmin === true;
  const inviterRole = user?.role || 'USER';
  const { data: organizations = [] } = useTeamInviteOrganizations(isTakkaAdmin);
  const myLevel = getLevel(inviterRole);
  const toast = useToaster();
  const roleLabel = useRoleLabel();
  const loadTeam = useCallback(async () => {
    return (await (await fetch('/settings/team')).json()).users as Array<{
      role: TeamRole;
      disabled: boolean;
      user: {
        email: string;
        id: string;
        name: string | null;
        lastName: string | null;
      };
    }>;
  }, [fetch]);

  const addMemberWithOrg = useCallback(() => {
    modals.openModal({
      classNames: {
        modal: 'bg-transparent text-textColor',
      },
      title: t('top_title_add_member', 'Add Member'),
      withCloseButton: true,
      children: (
        <AddMember
          isTakkaAdmin={isTakkaAdmin}
          inviterRole={inviterRole}
          currentOrgId={user?.orgId || ''}
          organizations={organizations}
        />
      ),
    });
  }, [inviterRole, isTakkaAdmin, modals, organizations, t, user?.orgId]);
  const { data, mutate } = useSWR('/api/teams', loadTeam, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
  });
  const remove = useCallback(
    (toRemove: {
        user: {
          id: string;
        };
      }) =>
      async () => {
        if (
          !(await deleteDialog(
            t('are_you_sure_remove_team_member', 'Are you sure you want to remove this team member?')
          ))
        ) {
          return;
        }
        await fetch(`/settings/team/${toRemove.user.id}`, {
          method: 'DELETE',
        });
        await mutate();
      },
    [fetch, mutate, t]
  );

  const update = useCallback(
    (userId: string, body: { role?: TeamRole; disabled?: boolean }) =>
      async () => {
        const response = await fetch(`/settings/team/${userId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        toast.show(
          response.ok
            ? t('team_member_updated', 'Team member updated')
            : t('team_member_update_failed', 'Failed to update team member'),
          response.ok ? 'success' : 'warning'
        );
        await mutate();
      },
    [fetch, mutate, t, toast]
  );

  const toggleDisabled = useCallback(
    (userId: string, disabled: boolean) => async () => {
      if (
        disabled &&
        !(await deleteDialog(
          t(
            'are_you_sure_disable_team_member',
            'Are you sure you want to disable this team member?'
          ),
          t('yes_confirm', 'Yes, confirm!')
        ))
      ) {
        return;
      }
      await update(userId, { disabled })();
    },
    [t, update]
  );

  const canManage = useCallback(
    (member: { role: TeamRole; user: { id: string } }) =>
      member.user.id !== user?.id &&
      (inviterRole === 'SUPERADMIN' || myLevel > getLevel(member.role)),
    [inviterRole, myLevel, user?.id]
  );

  return (
    <div className="flex flex-col">
      <h3 className="text-[20px]">{t('team_members', 'Team Members')}</h3>
      <div className="text-customColor18 mt-[4px]">
        {t(
          'invite_your_assistant_or_team_member_to_manage_your_account',
          'Invite your assistant or team member to manage your account'
        )}
      </div>
      <div className="my-[16px] mt-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px] flex flex-col gap-[24px]">
        <div className="overflow-x-auto rounded-[4px] border border-newTableBorder">
          <table className="table1 min-w-[760px]">
            <thead>
              <tr>
                <th>{t('member', 'Member')}</th>
                <th>{t('role', 'Role')}</th>
                <th>{t('status', 'Status')}</th>
                <th className="!text-right">{t('actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {(data || []).map((p) => (
                <tr
                  key={p.user.id}
                  className="border-b border-fifth last:border-b-0"
                >
                  <td>
                    <div className="font-medium break-words">
                      {[p.user.name, p.user.lastName]
                        .filter(Boolean)
                        .join(' ') || p.user.email}
                    </div>
                    {!!(p.user.name || p.user.lastName) && (
                      <div className="text-[12px] text-newTableText">
                        {p.user.email}
                      </div>
                    )}
                  </td>
                  <td>
                    {canManage(p) ? (
                      <select
                        value={p.role}
                        onChange={(e) =>
                          update(p.user.id, {
                            role: e.target.value as TeamRole,
                          })()
                        }
                        className="bg-newBgColorInner h-[32px] border border-newTableBorder rounded-[8px] px-[10px] text-[14px] text-textColor outline-none"
                      >
                        {(['USER', 'ADMIN', 'SUPERADMIN'] as TeamRole[])
                          .filter((role) => getLevel(role) <= myLevel)
                          .map((role) => (
                            <option key={role} value={role}>
                              {roleLabel(role)}
                            </option>
                          ))}
                      </select>
                    ) : (
                      roleLabel(p.role)
                    )}
                  </td>
                  <td>
                    <span className="text-[12px] px-[6px] rounded-[4px] border border-newTableBorder text-newTableText">
                      {p.disabled
                        ? t('disabled', 'Disabled')
                        : t('active', 'Active')}
                    </span>
                  </td>
                  <td>
                    <div className="flex justify-end items-center gap-[8px]">
                      {canManage(p) && (
                        <Button
                          className="!h-[24px] border border-newTableBorder rounded-[4px] text-[12px]"
                          onClick={toggleDisabled(p.user.id, !p.disabled)}
                          secondary={true}
                        >
                          {p.disabled
                            ? t('enable', 'Enable')
                            : t('disable', 'Disable')}
                        </Button>
                      )}
                      {+myLevel > +getLevel(p.role) && (
                        <Button
                          className={`!bg-customColor3 !h-[24px] border border-customColor21 rounded-[4px] text-[12px]`}
                          onClick={remove(p)}
                          secondary={true}
                        >
                          <div className="flex justify-center items-center gap-[4px]">
                            <div>
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="14"
                                height="15"
                                viewBox="0 0 14 15"
                                fill="none"
                              >
                                <path
                                  d="M11.8125 3.125H9.625V2.6875C9.625 2.3394 9.48672 2.00556 9.24058 1.75942C8.99444 1.51328 8.6606 1.375 8.3125 1.375H5.6875C5.3394 1.375 5.00556 1.51328 4.75942 1.75942C4.51328 2.00556 4.375 2.3394 4.375 2.6875V3.125H2.1875C2.07147 3.125 1.96019 3.17109 1.87814 3.25314C1.79609 3.33519 1.75 3.44647 1.75 3.5625C1.75 3.67853 1.79609 3.78981 1.87814 3.87186C1.96019 3.95391 2.07147 4 2.1875 4H2.625V11.875C2.625 12.1071 2.71719 12.3296 2.88128 12.4937C3.04538 12.6578 3.26794 12.75 3.5 12.75H10.5C10.7321 12.75 10.9546 12.6578 11.1187 12.4937C11.2828 12.3296 11.375 12.1071 11.375 11.875V4H11.8125C11.9285 4 12.0398 3.95391 12.1219 3.87186C12.2039 3.78981 12.25 3.67853 12.25 3.5625C12.25 3.44647 12.2039 3.33519 12.1219 3.25314C12.0398 3.17109 11.9285 3.125 11.8125 3.125ZM5.25 2.6875C5.25 2.57147 5.29609 2.46019 5.37814 2.37814C5.46019 2.29609 5.57147 2.25 5.6875 2.25H8.3125C8.42853 2.25 8.53981 2.29609 8.62186 2.37814C8.70391 2.46019 8.75 2.57147 8.75 2.6875V3.125H5.25V2.6875ZM10.5 11.875H3.5V4H10.5V11.875ZM6.125 6.1875V9.6875C6.125 9.80353 6.07891 9.91481 5.99686 9.99686C5.91481 10.0789 5.80353 10.125 5.6875 10.125C5.57147 10.125 5.46019 10.0789 5.37814 9.99686C5.29609 9.91481 5.25 9.80353 5.25 9.6875V6.1875C5.25 6.07147 5.29609 5.96019 5.37814 5.87814C5.46019 5.79609 5.57147 5.75 5.6875 5.75C5.80353 5.75 5.91481 5.79609 5.99686 5.87814C6.07891 5.96019 6.125 6.07147 6.125 6.1875ZM8.75 6.1875V9.6875C8.75 9.80353 8.70391 9.91481 8.62186 9.99686C8.53981 10.0789 8.42853 10.125 8.3125 10.125C8.19647 10.125 8.08519 10.0789 8.00314 9.99686C7.92109 9.91481 7.875 9.80353 7.875 9.6875V6.1875C7.875 6.07147 7.92109 5.96019 8.00314 5.87814C8.08519 5.79609 8.19647 5.75 8.3125 5.75C8.42853 5.75 8.53981 5.79609 8.62186 5.87814C8.70391 5.96019 8.75 6.07147 8.75 6.1875Z"
                                  fill="currentColor"
                                />
                              </svg>
                            </div>
                            <div>{t('remove', 'Remove')}</div>
                          </div>
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <Button onClick={addMemberWithOrg}>
            {t('add_another_member', 'Add another member')}
          </Button>
        </div>
      </div>
      <PendingInvitations />
    </div>
  );
};

export const PendingInvitations = () => {
  const fetch = useFetch();
  const user = useUser();
  const t = useT();
  const toast = useToaster();
  const roleLabel = useRoleLabel();
  const { data, mutate } = useInvitations();
  const invitations = Array.isArray(data) ? data : [];

  const resend = useCallback(
    (invitation: Invitation) => async () => {
      const response = await fetch(
        `/settings/team/invitations/${invitation.id}/resend`,
        { method: 'POST' }
      );
      if (!response.ok) {
        toast.show(t('invitation_failed', 'Invitation failed'), 'warning');
        return;
      }
      const { url } = await response.json();
      if (invitation.email) {
        toast.show(t('invitation_link_sent', 'Invitation link sent'));
      } else {
        copy(url);
        toast.show(t('link_copied_to_clipboard', 'Link copied to clipboard'));
      }
      await mutate();
    },
    [fetch, mutate, t, toast]
  );

  const cancel = useCallback(
    (invitation: Invitation) => async () => {
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_cancel_invitation',
            'Are you sure you want to cancel this invitation?'
          ),
          t('yes_confirm', 'Yes, confirm!')
        ))
      ) {
        return;
      }
      const response = await fetch(
        `/settings/team/invitations/${invitation.id}`,
        { method: 'DELETE' }
      );
      if (!response.ok) {
        toast.show(
          t('invitation_cancel_failed', 'Failed to cancel invitation'),
          'warning'
        );
        return;
      }
      await mutate();
    },
    [fetch, mutate, t, toast]
  );

  if (!invitations.length) {
    return null;
  }

  return (
    <div className="flex flex-col">
      <h3 className="text-[20px]">
        {t('pending_invitations', 'Pending invitations')}
      </h3>
      <div className="my-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px] flex flex-col gap-[16px]">
        {invitations.map((invitation) => (
          <div
            key={invitation.id}
            className="flex flex-wrap items-center gap-[8px]"
          >
            <div className="flex-[2] min-w-[200px] break-words">
              <div>
                {invitation.email || t('invitation_by_link', 'Invitation by link')}
              </div>
              <div className="text-[12px] text-newTableText">
                {user?.isTakkaAdmin && `${invitation.organization.name} · `}
                {t('invited_by', 'Invited by')} {invitation.invitedBy.email}
              </div>
            </div>
            <div className="flex-1 min-w-[120px]">
              {invitation.makeTakkaAdmin
                ? t('takka_admin', 'Takka admin')
                : roleLabel(invitation.role)}
            </div>
            <div className="flex-1 min-w-[140px] text-[14px] text-newTableText">
              {dayjs(invitation.expiresAt).isBefore(dayjs())
                ? t('expired', 'Expired')
                : `${t('expires_on', 'Expires on')} ${dayjs(
                    invitation.expiresAt
                  ).format('DD/MM/YYYY HH:mm')}`}
            </div>
            <Button
              className="!h-[24px] border border-newTableBorder rounded-[4px] text-[12px]"
              onClick={resend(invitation)}
              secondary={true}
            >
              {invitation.email
                ? t('resend', 'Resend')
                : t('copy_link', 'Copy Link')}
            </Button>
            <Button
              className="!h-[24px] border border-newTableBorder rounded-[4px] text-[12px]"
              onClick={cancel(invitation)}
              secondary={true}
            >
              {t('cancel', 'Cancel')}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
};
