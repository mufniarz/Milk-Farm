import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Functions } from '@angular/fire/functions';
import { provideTranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { FarmContextService } from '../../core/services/farm-context.service';
import { PricingComponent } from './pricing.component';

describe('PricingComponent', () => {
  let fixture: ComponentFixture<PricingComponent>;
  let component: PricingComponent;
  let authStub: { isAuthenticated: WritableSignal<boolean> };

  async function setup(authenticated = false): Promise<void> {
    authStub = { isAuthenticated: signal(authenticated) };
    await TestBed.configureTestingModule({
      imports: [PricingComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ lang: 'en' }),
        { provide: AuthService, useValue: authStub },
        { provide: Functions, useValue: {} },
        {
          provide: FarmContextService,
          useValue: {
            activeFarmId: signal(''),
            activeRole: signal(null),
            currencySymbol: signal('$'),
            farmRevision: signal(0),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PricingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => setup());

  it('renders the three live tiers', () => {
    expect(component.plans.map((plan) => plan.id)).toEqual([
      'starter',
      'professional',
      'enterprise',
    ]);
    expect(fixture.nativeElement.querySelectorAll('.plan-card').length).toBe(3);
    expect(component.plans.map((plan) => plan.priceKey)).toEqual([
      'PRICING.STARTER.PRICE',
      'PRICING.PROFESSIONAL.PRICE',
      'PRICING.ENTERPRISE.PRICE',
    ]);
  });

  it('sends guest trial CTAs to register and Enterprise to the sales inbox', () => {
    expect(fixture.nativeElement.querySelector('#pricing-start-trial').getAttribute('href')).toBe('/register');
    expect(fixture.nativeElement.querySelectorAll('.plan-cta').length).toBe(3);
    const salesLink = fixture.nativeElement.querySelector('a[href^="mailto:"]');
    expect(salesLink?.getAttribute('href')).toBe(component.enterpriseMailto);
  });

  it('shows the billing panel and no round-trip CTA for authenticated users', () => {
    authStub.isAuthenticated.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.public-header')).toBeNull();
    expect(fixture.nativeElement.querySelector('#your-plan')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('mf-billing-status')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#pricing-manage-plan')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#pricing-start-trial')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.plan-cta').length).toBe(1);
  });
});
