import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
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
    expect(component.trialRoute()).toBe('/register');
    expect(fixture.nativeElement.querySelector('#pricing-start-trial')).not.toBeNull();
    const salesLink = fixture.nativeElement.querySelector('a[href^="mailto:"]');
    expect(salesLink?.getAttribute('href')).toBe(component.enterpriseMailto);
  });

  it('sends authenticated users to the dashboard and hides the public header', () => {
    authStub.isAuthenticated.set(true);
    fixture.detectChanges();
    expect(component.trialRoute()).toBe('/dashboard');
    expect(component.ctaKeyFor(component.plans[0])).toBe('PRICING.GO_TO_DASHBOARD');
    expect(fixture.nativeElement.querySelector('.public-header')).toBeNull();
    expect(fixture.nativeElement.querySelector('#pricing-start-trial').getAttribute('href')).toBe('/dashboard');
  });
});
