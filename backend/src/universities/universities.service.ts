import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { University } from '@/database/entities/university.entity';

@Injectable()
export class UniversitiesService {
  constructor(
    @InjectRepository(University) private readonly universityRepository: Repository<University>,
  ) {}

  async listActive(): Promise<University[]> {
    return this.universityRepository.find({ where: { isActive: true }, order: { name: 'ASC' } });
  }

  async findById(id: string): Promise<University | null> {
    return this.universityRepository.findOne({ where: { id, isActive: true } });
  }

  async create(input: Partial<University>): Promise<University> {
    return this.universityRepository.save(this.universityRepository.create(input));
  }
}
