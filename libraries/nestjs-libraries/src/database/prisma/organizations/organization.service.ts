import { CreateOrgUserDto } from '@gitroom/nestjs-libraries/dtos/auth/create.org.user.dto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrganizationRepository,
  TAKKATECH_ORG_NAME,
} from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.repository';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { AddTeamMemberDto } from '@gitroom/nestjs-libraries/dtos/settings/add.team.member.dto';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import dayjs from 'dayjs';
import { TemporalService } from 'nestjs-temporal-core';
import {
  InvitationStatus,
  Organization,
  OrganizationInvitation,
  Role,
  ShortLinkPreference,
  User,
} from '@prisma/client';
import { UsersRepository } from '@gitroom/nestjs-libraries/database/prisma/users/users.repository';
import { UpdateTeamMemberDto } from '@gitroom/nestjs-libraries/dtos/settings/update.team.member.dto';
import { AutopostService } from '@gitroom/nestjs-libraries/database/prisma/autopost/autopost.service';

@Injectable()
export class OrganizationService {
  constructor(
    private _organizationRepository: OrganizationRepository,
    private _notificationsService: NotificationService,
    private _usersRepository: UsersRepository,
    private _temporalService: TemporalService
  ) {}
  async createOrgAndUser(
    body: Omit<CreateOrgUserDto, 'providerToken'> & { providerId?: string },
    ip: string,
    userAgent: string
  ) {
    return this._organizationRepository.createOrgAndUser(
      body,
      this._notificationsService.hasEmailProvider(),
      ip,
      userAgent
    );
  }

  async createUserOnly(
    body: Omit<CreateOrgUserDto, 'providerToken'> & { providerId?: string },
    ip: string,
    userAgent: string
  ) {
    return this._organizationRepository.createUserOnly(
      body,
      this._notificationsService.hasEmailProvider(),
      ip,
      userAgent
    );
  }

  async getCount() {
    return this._organizationRepository.getCount();
  }

  listForTakkaAdmin(user: User, page = 1) {
    if (!user?.isTakkaAdmin) {
      throw new ForbiddenException('Unauthorized');
    }

    return this._organizationRepository.listForTakkaAdmin(page);
  }

  createOrganization(user: User, organizationName: string) {
    if (!user?.isTakkaAdmin) {
      throw new ForbiddenException('Unauthorized');
    }

    const name = organizationName?.trim();
    if (!name || name.length < 3) {
      throw new BadRequestException('Organization name is required');
    }

    if (this.isTakkatech({ name })) {
      throw new ForbiddenException('This organization name is reserved');
    }

    return this._organizationRepository.createOrganizationOnly(name);
  }

  async updateDisabled(user: User, id: string, disabled: boolean) {
    await this.assertManageableOrganization(user, id);
    return this._organizationRepository.updateDisabled(id, disabled);
  }

  async deleteOrganization(user: User, id: string) {
    await this.assertManageableOrganization(user, id);

    const work = await this._organizationRepository.getScheduledWork(id);
    const deleted = await this._organizationRepository.deleteOrganization(id);

    for (const workflowId of [
      ...(work?.post || []).map((p) => `post_${p.id}`),
      ...(work?.autoPost || []).map((p) => `autopost-${p.id}`),
      `digest_email_workflow_${id}`,
      `streak_${id}`,
    ]) {
      try {
        await this._temporalService.terminateWorkflow(workflowId);
      } catch (err) {}
    }

    return deleted;
  }

  private async assertManageableOrganization(user: User, id: string) {
    if (!user?.isTakkaAdmin) {
      throw new ForbiddenException('Unauthorized');
    }

    const organization = await this.getOrgById(id);
    if (!organization) {
      throw new NotFoundException('Organization not found');
    }

    if (this.isTakkatech(organization)) {
      throw new ForbiddenException('Takkatech cannot be disabled or deleted');
    }
  }

  async createMaxUser(id: string, name: string, saasName: string, email: string) {
    return this._organizationRepository.createMaxUser(id, name, saasName, email);
  }

  async addUserToOrg(
    userId: string,
    id: string,
    orgId: string,
    role: 'USER' | 'ADMIN' | 'SUPERADMIN',
    makeTakkaAdmin = false
  ) {
    if (!(await this.isInvitationValid(id, orgId))) {
      return false;
    }

    // Opening a link while already a member must not use up the invitation
    const member = await this._organizationRepository.getTeamMember(
      orgId,
      userId
    );
    if (member) {
      return member.disabled ? false : member;
    }

    const added = await this._organizationRepository.addUserToOrg(
      userId,
      id,
      orgId,
      role
    );

    if (!added) {
      return false;
    }

    if (makeTakkaAdmin) {
      await this._usersRepository.updateTakkaAdmin(userId, true);
    }

    await this.acceptInvitation(id);

    return added;
  }

  async isInvitationValid(id: string, orgId: string) {
    const organization = await this.getOrgById(orgId);
    if (!organization || organization.disabled) {
      return false;
    }

    const invitation = await this._organizationRepository.getInvitationById(id);

    // Links created before invitations were stored have no record: their
    // expiration is still checked through the signed timeLimit.
    return !invitation || invitation.status === InvitationStatus.PENDING;
  }

  private async acceptInvitation(id: string) {
    const invitation = await this._organizationRepository.getInvitationById(id);
    if (!invitation) {
      return;
    }

    await this._organizationRepository.updateInvitation(id, {
      status: InvitationStatus.ACCEPTED,
    });
  }

  getOrgById(id: string) {
    return this._organizationRepository.getOrgById(id);
  }

  getOrgByApiKey(api: string) {
    return this._organizationRepository.getOrgByApiKey(api);
  }

  getUserOrg(id: string) {
    return this._organizationRepository.getUserOrg(id);
  }

  getOrgsByUserId(userId: string) {
    return this._organizationRepository.getOrgsByUserId(userId);
  }

  updateApiKey(orgId: string) {
    return this._organizationRepository.updateApiKey(orgId);
  }

  isTakkatech(org?: { name: string } | null) {
    return org?.name === TAKKATECH_ORG_NAME;
  }

  async updateName(orgId: string, name: string) {
    // Takkatech is identified by its name, renaming it would lock out every Takka admin
    if (
      this.isTakkatech(await this.getOrgById(orgId)) !==
      this.isTakkatech({ name })
    ) {
      throw new ForbiddenException('This organization name is reserved');
    }

    return this._organizationRepository.updateName(orgId, name);
  }

  getTeam(orgId: string) {
    return this._organizationRepository.getTeam(orgId);
  }

  getTeamMembers(orgId: string) {
    return this._organizationRepository.getTeamMembers(orgId);
  }

  async setStreak(organizationId: string, type: 'start' | 'end') {
    return this._organizationRepository.setStreak(organizationId, type);
  }

  getOrgByCustomerId(customerId: string) {
    return this._organizationRepository.getOrgByCustomerId(customerId);
  }

  listAllForTakkaAdminInvite(user: User) {
    if (!user?.isTakkaAdmin) {
      throw new ForbiddenException('Unauthorized');
    }

    return this._organizationRepository.listAllForInvite();
  }

  async inviteTeamMember(
    currentOrgId: string,
    body: AddTeamMemberDto,
    user: User,
    inviterRole: 'USER' | 'ADMIN' | 'SUPERADMIN'
  ) {
    let orgId = currentOrgId;

    if (body.organizationId) {
      if (!user?.isTakkaAdmin) {
        throw new ForbiddenException('Unauthorized');
      }

      if (body.organizationId === 'new') {
        const created = await this.createOrganization(
          user,
          body.organizationName || ''
        );
        orgId = created.id;
      } else {
        const target = await this.getOrgById(body.organizationId);
        if (!target || target.disabled) {
          throw new Error('Organization not found');
        }
        orgId = body.organizationId;
      }
    }

    if (
      body.role === 'SUPERADMIN' &&
      inviterRole !== 'SUPERADMIN' &&
      !user?.isTakkaAdmin
    ) {
      throw new ForbiddenException('Only super admins can invite super admins');
    }

    if (body.makeTakkaAdmin) {
      if (!user?.isTakkaAdmin) {
        throw new ForbiddenException('Unauthorized');
      }

      const targetOrg = await this.getOrgById(orgId);
      if (!this.isTakkatech(targetOrg)) {
        throw new Error('Takka admin can only be invited to Takkatech');
      }
    }

    const invitation = await this._organizationRepository.createInvitation({
      organizationId: orgId,
      invitedByUserId: user.id,
      email: (body.sendEmail && body.email) || null,
      role: body.role as Role,
      makeTakkaAdmin: !!body.makeTakkaAdmin,
      expiresAt: dayjs().add(2, 'day').toDate(),
    });

    return this.sendInvitation(invitation, body.sendEmail);
  }

  private async sendInvitation(
    invitation: OrganizationInvitation,
    sendEmail: boolean
  ) {
    const url =
      process.env.FRONTEND_URL +
      `/?org=${AuthService.signJWT({
        email: invitation.email,
        role: invitation.role,
        ...(invitation.makeTakkaAdmin ? { makeTakkaAdmin: true } : {}),
        orgId: invitation.organizationId,
        timeLimit: dayjs(invitation.expiresAt).format('YYYY-MM-DD HH:mm:ss'),
        id: invitation.id,
      })}`;

    if (sendEmail && invitation.email) {
      await this._notificationsService.sendEmail(
        invitation.email,
        'You have been invited to join an organization',
        `You have been invited to join an organization. Click <a href="${url}">here</a> to join.<br />The link will expire in 2 days.`
      );
    }
    return { url };
  }

  async listInvitations(org: Organization, user: User) {
    if (!user.isTakkaAdmin) {
      this.assertOrgAdmin(org);
    }

    const invitations =
      await this._organizationRepository.listPendingInvitations(
        user.isTakkaAdmin ? undefined : org.id
      );

    return invitations.filter((f) => user.isTakkaAdmin || !f.makeTakkaAdmin);
  }

  async resendInvitation(org: Organization, user: User, id: string) {
    const invitation = await this.getManageableInvitation(org, user, id);
    const updated = await this._organizationRepository.updateInvitation(
      invitation.id,
      { expiresAt: dayjs().add(2, 'day').toDate() }
    );

    return this.sendInvitation(updated, true);
  }

  async cancelInvitation(org: Organization, user: User, id: string) {
    const invitation = await this.getManageableInvitation(org, user, id);
    await this._organizationRepository.updateInvitation(invitation.id, {
      status: InvitationStatus.CANCELLED,
    });

    return { success: true };
  }

  private async getManageableInvitation(
    org: Organization,
    user: User,
    id: string
  ) {
    if (!user.isTakkaAdmin) {
      this.assertOrgAdmin(org);
    }

    const invitation = await this._organizationRepository.getInvitationById(id);
    if (
      !invitation ||
      invitation.status !== InvitationStatus.PENDING ||
      (!user.isTakkaAdmin &&
        (invitation.makeTakkaAdmin || invitation.organizationId !== org.id))
    ) {
      throw new NotFoundException('Invitation not found');
    }

    if (
      !user.isTakkaAdmin &&
      this.getLevel(this.getMyRole(org)) < this.getLevel(invitation.role)
    ) {
      throw new ForbiddenException('Unauthorized');
    }

    return invitation;
  }

  private getMyRole(org: Organization): Role {
    // @ts-ignore
    return org.users?.[0]?.role || 'USER';
  }

  private getLevel(role: Role) {
    return role === 'USER' ? 0 : role === 'ADMIN' ? 1 : 2;
  }

  private assertOrgAdmin(org: Organization) {
    if (this.getMyRole(org) === 'USER') {
      throw new ForbiddenException('Unauthorized');
    }
  }

  async updateTeamMember(
    org: Organization,
    user: User,
    userId: string,
    body: UpdateTeamMemberDto
  ) {
    this.assertOrgAdmin(org);

    if (userId === user.id) {
      throw new ForbiddenException('You cannot update your own membership');
    }

    const member = await this._organizationRepository.getTeamMember(
      org.id,
      userId
    );
    if (!member) {
      throw new NotFoundException('User is not part of this organization');
    }

    const myRole = this.getMyRole(org);
    if (
      myRole !== 'SUPERADMIN' &&
      (this.getLevel(myRole) <= this.getLevel(member.role) ||
        (body.role && this.getLevel(myRole) < this.getLevel(body.role)))
    ) {
      throw new ForbiddenException(
        'You do not have permission to update this user'
      );
    }

    await this._organizationRepository.updateTeamMember(org.id, userId, {
      role: body.role,
      disabled: body.disabled,
    });

    if (body.disabled && this.isTakkatech(org)) {
      await this._usersRepository.updateTakkaAdmin(userId, false);
    }

    return { success: true };
  }

  async deleteTeamMember(org: Organization, userId: string) {
    const userOrgs = await this._organizationRepository.getOrgsByUserId(userId);
    const findOrgToDelete = userOrgs.find((orgUser) => orgUser.id === org.id);
    if (!findOrgToDelete) {
      throw new Error('User is not part of this organization');
    }

    const myLevel = this.getLevel(this.getMyRole(org));
    const userLevel = this.getLevel(findOrgToDelete.users[0].role);

    if (myLevel < userLevel) {
      throw new Error('You do not have permission to delete this user');
    }

    const deleted = await this._organizationRepository.deleteTeamMember(
      org.id,
      userId
    );

    if (this.isTakkatech(org)) {
      await this._usersRepository.updateTakkaAdmin(userId, false);
    }

    return deleted;
  }

  disableOrEnableNonSuperAdminUsers(orgId: string, disable: boolean) {
    return this._organizationRepository.disableOrEnableNonSuperAdminUsers(
      orgId,
      disable
    );
  }

  getShortlinkPreference(orgId: string) {
    return this._organizationRepository.getShortlinkPreference(orgId);
  }

  updateShortlinkPreference(orgId: string, shortlink: ShortLinkPreference) {
    return this._organizationRepository.updateShortlinkPreference(
      orgId,
      shortlink
    );
  }

  async createTakkaAdminUser(
    body: { email: string; password: string },
    ip: string,
    userAgent: string,
    inviteId?: string
  ) {
    const created = await this._organizationRepository.createTakkaAdminUser(
      body,
      this._notificationsService.hasEmailProvider(),
      ip,
      userAgent
    );

    if (inviteId) {
      await this.acceptInvitation(inviteId);
    }

    return created;
  }

  createImpersonationLog(
    adminId: string,
    userId: string,
    organizationId: string
  ) {
    return this._organizationRepository.createImpersonationLog(
      adminId,
      userId,
      organizationId
    );
  }

  listImpersonationLogs() {
    return this._organizationRepository.listImpersonationLogs();
  }
}
