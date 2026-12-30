import { Transform } from 'class-transformer';
import { instantPattern, withLimaOffset } from '../../commercial-time';
import { IsDateString, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';

export class CreateReminderDto {
  @IsString()
  @Length(2, 150)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @Transform(withLimaOffset)
  @Matches(instantPattern)
  @IsDateString({ strict: true, strictSeparator: true })
  dueAt!: string;

  @IsOptional()
  @IsUUID()
  leadId?: string | null;
}

export class UpdateReminderDto {
  @IsOptional()
  @IsString()
  @Length(2, 150)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @Transform(withLimaOffset)
  @Matches(instantPattern)
  @IsDateString({ strict: true, strictSeparator: true })
  dueAt?: string;

  @IsOptional()
  @Transform(withLimaOffset)
  @Matches(instantPattern)
  @IsDateString({ strict: true, strictSeparator: true })
  completedAt?: string | null;

  @IsOptional()
  @IsUUID()
  leadId?: string | null;
}
