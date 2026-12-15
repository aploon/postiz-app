import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export class UpdateTeamMemberDto {
  @IsOptional()
  @IsIn(['USER', 'ADMIN', 'SUPERADMIN'])
  role?: 'USER' | 'ADMIN' | 'SUPERADMIN';

  @IsOptional()
  @IsBoolean()
  disabled?: boolean;
}
