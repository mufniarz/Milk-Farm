import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Functions } from '@angular/fire/functions';
import { FarmRole } from '../models/user.model';
import { FarmContextService } from '../services/farm-context.service';
import { BillingStatusComponent } from './billing-status.component';

describe('BillingStatusComponent', () => {
  let fixture: ComponentFixture<BillingStatusComponent>;
  let component: BillingStatusComponent;
  let role: WritableSignal<FarmRole | null>;

  const trialStatus = {
    plan: 'trial',
    planStatus: 'trial',
    seatLimit: null,
    activeSeats: 1,
    seatLimitExceeded: false,
    manualBilling: false,
  };
  const paidStatus = {
    plan: 'starter',
    planStatus: 'active',
    seatLimit: 3,
    activeSeats: 1,
    seatLimitExceeded: false,
    manualBilling: false,
  };

  beforeEach(async () => {
    role = signal<FarmRole | null>('owner');
    await TestBed.configureTestingModule({
      imports: [BillingStatusComponent],
      providers: [
        { provide: Functions, useValue: {} },
        {
          provide: FarmContextService,
          useValue: {
            activeFarmId: signal(''),
            activeRole: role,
            currencySymbol: signal('$'),
            farmRevision: signal(0),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BillingStatusComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('hides all billing actions for consultants and farm admins', () => {
    for (const nonOwner of ['consultant', 'farmAdmin'] as const) {
      role.set(nonOwner);
      component.status.set(trialStatus);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.plan-picker')).toBeNull();
      expect(fixture.nativeElement.querySelector('.portal-btn')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Free trial');
    }
  });

  it('shows the plan picker to the owner during a trial', () => {
    role.set('owner');
    component.status.set(trialStatus);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.plan-picker')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.portal-btn')).toBeNull();
  });

  it('shows Manage billing to the owner on a paid plan, without checkout', () => {
    role.set('owner');
    component.status.set(paidStatus);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.portal-btn')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.plan-picker')).toBeNull();
  });
});
