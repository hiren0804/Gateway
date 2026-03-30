import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';
import { Source } from '../sources/source.entity';
import { FieldMapping } from './field-mapping.entity';

@Entity('mapping_profiles')
export class MappingProfile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ nullable: true })
  internalPath: string;

  @Column({ nullable: true })
  description: string;

  /** Your middleware source (whose field names you keep intact) */
  @ManyToOne(() => Source, { nullable: true, onDelete: 'SET NULL' })
  mySource: Source;

  @Column({ nullable: true })
  mySourceId: string;

  /** The third-party / db source to map FROM */
  @ManyToOne(() => Source, { nullable: true, onDelete: 'SET NULL' })
  externalSource: Source;

  @Column({ nullable: true })
  externalSourceId: string;

  /** JSON path inside external response to reach the array/object to map */
  @Column({ nullable: true })
  responseRootPath: string; // e.g. "data.visitors" or "results"

  /** Optional JSON wrapper to place the mapped list/object back into before returning to client */
  @Column({ nullable: true })
  myResponseRootPath: string; // e.g. "responseResult"

  @OneToMany(() => FieldMapping, (fm) => fm.profile, { cascade: true, eager: true })
  fieldMappings: FieldMapping[];

  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  /** Strip all unmapped fields from output (default: true) */
  @Column({ default: true })
  strictMode: boolean;
}

