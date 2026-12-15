import { IsDefined, IsString, MinLength } from 'class-validator';

export class CreateOrganizationDto {
  @IsDefined()
  @IsString()
  @MinLength(3)
  name: string;
}
