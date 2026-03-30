import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn,
} from 'typeorm';
import { MappingProfile } from './mapping-profile.entity';

export enum TransformType {
  DIRECT = 'direct',           // straight copy
  RENAME = 'rename',           // different key name, same value
  STATIC = 'static',           // always use a static value
  TEMPLATE = 'template',       // string template with {field} placeholders
  JS_EXPRESSION = 'js_expr',   // eval a JS snippet (value, row available)
  DATE_FORMAT = 'date_format',
  NUMBER_FORMAT = 'number_format',
}

@Entity('field_mappings')
export class FieldMapping {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  myField: string; // field key in YOUR middleware api

  @Column({ nullable: true })
  sourceField: string; // field key in the third-party / db source

  @Column({ type: 'varchar', default: TransformType.RENAME })
  transform: TransformType;

  @Column({ type: 'text', nullable: true })
  transformConfig: string; // JSON: { staticValue, template, expression, format }

  @Column({ default: false })
  required: boolean;

  @Column({ nullable: true })
  defaultValue: string;

  @Column({ default: 0 })
  order: number;

  @ManyToOne(() => MappingProfile, (p) => p.fieldMappings, { onDelete: 'CASCADE' })
  profile: MappingProfile;

  @Column()
  profileId: string;

  @CreateDateColumn()
  createdAt: Date;
}
