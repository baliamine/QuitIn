import { BadRequestException } from '@nestjs/common';
import { ApplicationStatus } from '@prisma/client';
import { assertTransition } from './transitions';

describe('application status transitions', () => {
  it('lets a company move a submitted application to viewed', () => {
    expect(() =>
      assertTransition('company', ApplicationStatus.PENDING, ApplicationStatus.REVIEWED),
    ).not.toThrow();
  });

  it('blocks skipping backward from an offer', () => {
    expect(() =>
      assertTransition('company', ApplicationStatus.ACCEPTED, ApplicationStatus.PENDING),
    ).toThrow(BadRequestException);
  });

  it('lets a candidate withdraw and later reopen a draft', () => {
    expect(() =>
      assertTransition('candidate', ApplicationStatus.INTERVIEW, ApplicationStatus.WITHDRAWN),
    ).not.toThrow();
    expect(() =>
      assertTransition('candidate', ApplicationStatus.WITHDRAWN, ApplicationStatus.DRAFT),
    ).not.toThrow();
  });

  it('lets a company hire from an offer and blocks hiring from a new application', () => {
    expect(() =>
      assertTransition('company', ApplicationStatus.ACCEPTED, ApplicationStatus.HIRED),
    ).not.toThrow();
    expect(() =>
      assertTransition('company', ApplicationStatus.PENDING, ApplicationStatus.HIRED),
    ).toThrow(BadRequestException);
  });

  it('stops a candidate from shortlisting themselves', () => {
    expect(() =>
      assertTransition('candidate', ApplicationStatus.PENDING, ApplicationStatus.SHORTLISTED),
    ).toThrow(BadRequestException);
  });
});
