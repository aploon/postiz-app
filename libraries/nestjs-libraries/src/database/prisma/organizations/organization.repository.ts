import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import {
  InvitationStatus,
  PostRequestStatus,
  Role,
  ShortLinkPreference,
  SubscriptionTier,
} from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import { CreateOrgUserDto } from '@gitroom/nestjs-libraries/dtos/auth/create.org.user.dto';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';

export const TAKKATECH_ORG_NAME = 'Takkatech';

const DISPLAY_POST_REQUEST_STATUSES: PostRequestStatus[] = [
  PostRequestStatus.APPROVED,
  PostRequestStatus.REJECTED,
  PostRequestStatus.SCHEDULED,
  PostRequestStatus.PUBLISHED,
];

@Injectable()
export class OrganizationRepository {
  constructor(
    private _organization: PrismaRepository<'organization'>,
    private _userOrg: PrismaRepository<'userOrganization'>,
    private _user: PrismaRepository<'user'>,
    private _postRequest: PrismaRepository<'postRequest'>,
    private _invitation: PrismaRepository<'organizationInvitation'>,
    private _impersonationLog: PrismaRepository<'impersonationLog'>,
    private _transaction: PrismaTransaction
  ) {}

  createMaxUser(id: string, name: string, saasName: string, email: string) {
    return this._organization.model.organization.create({
      select: {
        id: true,
        apiKey: true,
      },
      data: {
        name: name ? `${name}###${id}` : `Unnamed User###${id}`,
        apiKey: AuthService.fixedEncryption(makeId(20)),
        isTrailing: false,
        subscription: {
          create: {
            totalChannels: 1000000,
            subscriptionTier: 'ULTIMATE',
            isLifetime: true,
            period: 'YEARLY',
          },
        },
        users: {
          create: {
            role: Role.SUPERADMIN,
            user: {
              create: {
                activated: true,
                email: email
                  ? email.split('@').join(`+${saasName}@`)
                  : `${saasName}+` + makeId(10) + '@postiz.com',
                name: name ? `${name}###${id}` : `Unnamed User###${id}`,
                providerName: 'LOCAL',
                password: AuthService.hashPassword(makeId(500)),
                timezone: 0,
              },
            },
          },
        },
      },
    });
  }

  getOrgByApiKey(api: string) {
    return this._organization.model.organization.findFirst({
      where: {
        apiKey: api,
        disabled: false,
      },
      include: {
        subscription: {
          select: {
            subscriptionTier: true,
            totalChannels: true,
            isLifetime: true,
          },
        },
      },
    });
  }

  getCount() {
    return this._organization.model.organization.count();
  }

  async listForTakkaAdmin(page = 1) {
    const pageSize = 20;
    const pageNum = Math.max(0, (page || 1) - 1);

    const [total, organizations, statusGroups] = await Promise.all([
      this._organization.model.organization.count(),
      this._organization.model.organization.findMany({
        select: {
          id: true,
          name: true,
          disabled: true,
          createdAt: true,
          _count: {
            select: {
              users: {
                where: { disabled: false },
              },
              postRequests: true,
            },
          },
        },
        orderBy: { name: 'asc' },
        skip: pageNum * pageSize,
        take: pageSize,
      }),
      this._postRequest.model.postRequest.groupBy({
        by: ['organizationId', 'status'],
        where: {
          status: { in: DISPLAY_POST_REQUEST_STATUSES },
        },
        _count: { _all: true },
      }),
    ]);

    const statusByOrg = new Map<
      string,
      Partial<Record<PostRequestStatus, number>>
    >();
    for (const row of statusGroups) {
      const current = statusByOrg.get(row.organizationId) || {};
      current[row.status] = row._count._all;
      statusByOrg.set(row.organizationId, current);
    }

    return {
      results: organizations.map((org) => {
        const counts = statusByOrg.get(org.id) || {};
        return {
          id: org.id,
          name: org.name,
          disabled: org.disabled,
          createdAt: org.createdAt,
          usersCount: org._count.users,
          postRequestsCount: org._count.postRequests,
          approvedCount: counts[PostRequestStatus.APPROVED] || 0,
          rejectedCount: counts[PostRequestStatus.REJECTED] || 0,
          scheduledCount: counts[PostRequestStatus.SCHEDULED] || 0,
          publishedCount: counts[PostRequestStatus.PUBLISHED] || 0,
        };
      }),
      pages: Math.max(1, Math.ceil(total / pageSize)),
      total,
    };
  }

  getUserOrg(id: string) {
    return this._userOrg.model.userOrganization.findFirst({
      where: {
        id,
      },
      select: {
        user: true,
        organization: {
          include: {
            users: {
              select: {
                id: true,
                disabled: true,
                role: true,
                userId: true,
              },
            },
            subscription: {
              select: {
                subscriptionTier: true,
                totalChannels: true,
                isLifetime: true,
              },
            },
          },
        },
      },
    });
  }

  getImpersonateUser(name: string) {
    return this._userOrg.model.userOrganization.findMany({
      where: {
        OR: [
          {
            organizationId: {
              contains: name,
            },
          },
          {
            organization: {
              name: {
                contains: name,
                mode: 'insensitive',
              },
            },
          },
          {
            user: {
              OR: [
                {
                  name: {
                    contains: name,
                    mode: 'insensitive',
                  },
                },
                {
                  email: {
                    contains: name,
                    mode: 'insensitive',
                  },
                },
                {
                  id: {
                    contains: name,
                  },
                },
              ],
            },
          },
        ],
      },
      select: {
        id: true,
        role: true,
        organization: {
          select: {
            id: true,
            name: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  createImpersonationLog(
    adminId: string,
    userId: string,
    organizationId: string
  ) {
    return this._impersonationLog.model.impersonationLog.create({
      data: {
        adminId,
        userId,
        organizationId,
      },
    });
  }

  listImpersonationLogs() {
    return this._impersonationLog.model.impersonationLog.findMany({
      select: {
        id: true,
        createdAt: true,
        admin: { select: { email: true } },
        user: { select: { email: true } },
        organization: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  updateApiKey(orgId: string) {
    return this._organization.model.organization.update({
      where: {
        id: orgId,
      },
      data: {
        apiKey: AuthService.fixedEncryption(makeId(20)),
      },
    });
  }

  updateName(orgId: string, name: string) {
    return this._organization.model.organization.update({
      where: {
        id: orgId,
      },
      data: {
        name,
      },
      select: {
        id: true,
        name: true,
      },
    });
  }

  async getOrgsByUserId(userId: string) {
    return this._organization.model.organization.findMany({
      where: {
        disabled: false,
        users: {
          some: {
            userId,
          },
        },
      },
      include: {
        users: {
          where: {
            userId,
          },
          select: {
            disabled: true,
            role: true,
          },
        },
        subscription: {
          select: {
            subscriptionTier: true,
            totalChannels: true,
            isLifetime: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getOrgById(id: string) {
    return this._organization.model.organization.findUnique({
      where: {
        id,
      },
    });
  }

  updateDisabled(id: string, disabled: boolean) {
    return this._organization.model.organization.update({
      where: {
        id,
      },
      data: {
        disabled,
        // Channels are not turned back on with the organization, so that
        // nothing is posted before someone checked them
        ...(disabled
          ? {
              Integration: {
                updateMany: {
                  where: { disabled: false, deletedAt: null },
                  data: { disabled: true },
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        disabled: true,
      },
    });
  }

  getScheduledWork(id: string) {
    return this._organization.model.organization.findUnique({
      where: {
        id,
      },
      select: {
        post: {
          where: {
            parentPostId: null,
            OR: [
              { state: 'QUEUE' },
              { childrenPost: { some: {} } },
              { intervalInDays: { not: null } },
            ],
          },
          select: { id: true },
        },
        autoPost: { select: { id: true } },
      },
    });
  }

  // Permanently removes the organization with everything that belongs to it.
  // Users are kept, only their membership is removed. The order follows the
  // foreign keys: an entity is deleted before the ones it points to.
  deleteOrganization(id: string) {
    const byOrg = { where: { organizationId: id } };

    return this._transaction.model.$transaction(
      async (tx) => {
        await tx.payoutProblems.deleteMany({
          where: { order: { messageGroup: { buyerOrganizationId: id } } },
        });
        await tx.orderItems.deleteMany({
          where: {
            OR: [
              { order: { messageGroup: { buyerOrganizationId: id } } },
              { integration: { organizationId: id } },
            ],
          },
        });
        await tx.orders.deleteMany({
          where: { messageGroup: { buyerOrganizationId: id } },
        });
        await tx.messages.deleteMany({
          where: { group: { buyerOrganizationId: id } },
        });
        await tx.messagesGroup.deleteMany({
          where: { buyerOrganizationId: id },
        });

        await tx.tagsPosts.deleteMany({
          where: {
            OR: [{ post: { organizationId: id } }, { tag: { orgId: id } }],
          },
        });
        await tx.comments.deleteMany({
          where: {
            OR: [{ organizationId: id }, { post: { organizationId: id } }],
          },
        });
        await tx.errors.deleteMany({
          where: {
            OR: [{ organizationId: id }, { post: { organizationId: id } }],
          },
        });
        await tx.post.deleteMany(byOrg);

        await tx.plugs.deleteMany(byOrg);
        await tx.exisingPlugData.deleteMany({
          where: { integration: { organizationId: id } },
        });
        await tx.integrationsWebhooks.deleteMany({
          where: {
            OR: [
              { integration: { organizationId: id } },
              { webhook: { organizationId: id } },
            ],
          },
        });
        await tx.integration.deleteMany(byOrg);
        await tx.customer.deleteMany({ where: { orgId: id } });
        await tx.webhooks.deleteMany(byOrg);
        await tx.tags.deleteMany({ where: { orgId: id } });
        await tx.autoPost.deleteMany(byOrg);
        await tx.sets.deleteMany(byOrg);
        await tx.signatures.deleteMany(byOrg);
        await tx.thirdParty.deleteMany(byOrg);
        await tx.notifications.deleteMany(byOrg);
        await tx.gitHub.deleteMany(byOrg);
        await tx.credits.deleteMany(byOrg);
        await tx.usedCodes.deleteMany({ where: { orgId: id } });
        await tx.subscription.deleteMany(byOrg);

        await tx.oAuthAuthorization.deleteMany({
          where: {
            OR: [{ organizationId: id }, { oauthApp: { organizationId: id } }],
          },
        });
        await tx.oAuthApp.deleteMany(byOrg);

        await tx.media.deleteMany(byOrg);
        await tx.postRequest.deleteMany(byOrg);
        await tx.postRequestCategory.deleteMany(byOrg);
        await tx.otherRequest.deleteMany(byOrg);

        await tx.mastra_messages.deleteMany({ where: { resourceId: id } });
        await tx.mastra_threads.deleteMany({ where: { resourceId: id } });
        await tx.mastra_scorers.deleteMany({ where: { resourceId: id } });
        await tx.mastra_resources.deleteMany({ where: { id } });

        await tx.organizationInvitation.deleteMany(byOrg);
        await tx.impersonationLog.deleteMany(byOrg);
        await tx.userOrganization.deleteMany(byOrg);

        return tx.organization.delete({
          where: { id },
          select: { id: true, name: true },
        });
      },
      { timeout: 120000 }
    );
  }

  createOrganizationOnly(name: string) {
    return this._organization.model.organization.create({
      data: {
        name,
        apiKey: AuthService.fixedEncryption(makeId(20)),
        allowTrial: true,
        isTrailing: true,
      },
      select: {
        id: true,
        name: true,
      },
    });
  }

  listAllForInvite() {
    return this._organization.model.organization.findMany({
      where: { disabled: false },
      select: {
        id: true,
        name: true,
      },
      orderBy: {
        name: 'asc',
      },
    });
  }

  async addUserToOrg(
    userId: string,
    id: string,
    orgId: string,
    role: 'USER' | 'ADMIN' | 'SUPERADMIN'
  ) {
    const checkIfInviteExists = await this._user.model.user.findFirst({
      where: {
        inviteId: id,
      },
    });

    if (checkIfInviteExists) {
      return false;
    }

    const checkForSubscription =
      await this._organization.model.organization.findFirst({
        where: {
          id: orgId,
        },
        select: {
          subscription: true,
        },
      });

    if (
      process.env.STRIPE_PUBLISHABLE_KEY &&
      checkForSubscription?.subscription?.subscriptionTier ===
        SubscriptionTier.STANDARD
    ) {
      return false;
    }

    const create = await this._userOrg.model.userOrganization.create({
      data: {
        role,
        userId,
        organizationId: orgId,
      },
    });

    await this._user.model.user.update({
      where: {
        id: userId,
      },
      data: {
        inviteId: id,
      },
    });

    return create;
  }

  async createOrgAndUser(
    body: Omit<CreateOrgUserDto, 'providerToken'> & { providerId?: string },
    hasEmail: boolean,
    ip: string,
    userAgent: string
  ) {
    return this._organization.model.organization.create({
      data: {
        name: body.company,
        apiKey: AuthService.fixedEncryption(makeId(20)),
        allowTrial: true,
        isTrailing: true,
        users: {
          create: {
            role: Role.SUPERADMIN,
            user: {
              create: {
                activated: body.provider !== 'LOCAL' || !hasEmail,
                email: body.email,
                password: body.password
                  ? AuthService.hashPassword(body.password)
                  : '',
                providerName: body.provider,
                providerId: body.providerId || '',
                timezone: 0,
                ip,
                agent: userAgent,
              },
            },
          },
        },
      },
      select: {
        id: true,
        users: {
          select: {
            user: true,
          },
        },
      },
    });
  }

  async createUserOnly(
    body: Omit<CreateOrgUserDto, 'providerToken'> & { providerId?: string },
    hasEmail: boolean,
    ip: string,
    userAgent: string
  ) {
    return this._user.model.user.create({
      data: {
        activated: body.provider !== 'LOCAL' || !hasEmail,
        email: body.email,
        password: body.password
          ? AuthService.hashPassword(body.password)
          : '',
        providerName: body.provider,
        providerId: body.providerId || '',
        timezone: 0,
        ip,
        agent: userAgent,
      },
    });
  }

  getOrgByCustomerId(customerId: string) {
    return this._organization.model.organization.findFirst({
      where: {
        paymentId: customerId,
      },
    });
  }

  async setStreak(organizationId: string, type: 'start' | 'end') {
    try {
      await this._organization.model.organization.update({
        where: {
          id: organizationId,
          ...(type === 'start'
            ? {
                streakSince: null,
              }
            : {}),
        },
        data: {
          ...(type === 'end' ? { streakSince: null } : {}),
          ...(type === 'start' ? { streakSince: new Date() } : {}),
        },
      });
    } catch (err) {}
  }

  async getTeam(orgId: string) {
    return this._organization.model.organization.findUnique({
      where: {
        id: orgId,
      },
      select: {
        users: {
          where: { disabled: false, organization: { disabled: false } },
          select: {
            role: true,
            user: {
              select: {
                email: true,
                id: true,
                sendSuccessEmails: true,
                sendFailureEmails: true,
                sendStreakEmails: true,
              },
            },
          },
        },
      },
    });
  }

  async getTeamMembers(orgId: string) {
    return this._organization.model.organization.findUnique({
      where: {
        id: orgId,
      },
      select: {
        users: {
          select: {
            role: true,
            disabled: true,
            user: {
              select: {
                id: true,
                email: true,
                name: true,
                lastName: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  getTeamMember(orgId: string, userId: string) {
    return this._userOrg.model.userOrganization.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId: orgId,
        },
      },
    });
  }

  updateTeamMember(
    orgId: string,
    userId: string,
    data: { role?: Role; disabled?: boolean }
  ) {
    return this._userOrg.model.userOrganization.update({
      where: {
        userId_organizationId: {
          userId,
          organizationId: orgId,
        },
      },
      data,
    });
  }

  createInvitation(data: {
    organizationId: string;
    invitedByUserId: string;
    email: string | null;
    role: Role;
    makeTakkaAdmin: boolean;
    expiresAt: Date;
  }) {
    return this._invitation.model.organizationInvitation.create({ data });
  }

  getInvitationById(id: string) {
    return this._invitation.model.organizationInvitation.findUnique({
      where: { id },
    });
  }

  listPendingInvitations(orgId?: string) {
    return this._invitation.model.organizationInvitation.findMany({
      where: {
        status: InvitationStatus.PENDING,
        organization: { disabled: false },
        ...(orgId ? { organizationId: orgId } : {}),
      },
      select: {
        id: true,
        email: true,
        role: true,
        makeTakkaAdmin: true,
        expiresAt: true,
        organization: { select: { id: true, name: true } },
        invitedBy: { select: { email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  updateInvitation(
    id: string,
    data: { status?: InvitationStatus; expiresAt?: Date }
  ) {
    return this._invitation.model.organizationInvitation.update({
      where: { id },
      data,
    });
  }

  getAllUsersOrgs(orgId: string) {
    return this._organization.model.organization.findUnique({
      where: {
        id: orgId,
      },
      select: {
        users: {
          where: { disabled: false, organization: { disabled: false } },
          select: {
            user: {
              select: {
                email: true,
                id: true,
                sendSuccessEmails: true,
                sendFailureEmails: true,
              },
            },
          },
        },
      },
    });
  }

  async deleteTeamMember(orgId: string, userId: string) {
    return this._userOrg.model.userOrganization.delete({
      where: {
        userId_organizationId: {
          userId,
          organizationId: orgId,
        },
      },
    });
  }

  disableOrEnableNonSuperAdminUsers(orgId: string, disable: boolean) {
    return this._userOrg.model.userOrganization.updateMany({
      where: {
        organizationId: orgId,
        role: {
          not: Role.SUPERADMIN,
        },
      },
      data: {
        disabled: disable,
      },
    });
  }

  getShortlinkPreference(orgId: string) {
    return this._organization.model.organization.findUnique({
      where: {
        id: orgId,
      },
      select: {
        shortlink: true,
      },
    });
  }

  updateShortlinkPreference(orgId: string, shortlink: ShortLinkPreference) {
    return this._organization.model.organization.update({
      where: {
        id: orgId,
      },
      data: {
        shortlink,
      },
    });
  }

  async ensureTakkatechOrganization() {
    const existing = await this._organization.model.organization.findFirst({
      where: { name: TAKKATECH_ORG_NAME },
    });

    if (existing) {
      return existing;
    }

    return this._organization.model.organization.create({
      data: {
        name: TAKKATECH_ORG_NAME,
        apiKey: AuthService.fixedEncryption(makeId(20)),
        allowTrial: true,
        isTrailing: true,
      },
    });
  }

  async createTakkaAdminUser(
    body: { email: string; password: string },
    hasEmail: boolean,
    ip: string,
    userAgent: string
  ) {
    const organization = await this.ensureTakkatechOrganization();

    const user = await this._user.model.user.create({
      data: {
        activated: !hasEmail,
        email: body.email,
        password: AuthService.hashPassword(body.password),
        providerName: 'LOCAL',
        providerId: '',
        timezone: 0,
        ip,
        agent: userAgent,
        isTakkaAdmin: true,
      },
    });

    await this._userOrg.model.userOrganization.create({
      data: {
        role: Role.SUPERADMIN,
        userId: user.id,
        organizationId: organization.id,
      },
    });

    return { organization, user };
  }
}
