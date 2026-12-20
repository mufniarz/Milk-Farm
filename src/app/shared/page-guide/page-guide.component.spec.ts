import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import enMessages from '../../../assets/i18n/en.json';
import itMessages from '../../../assets/i18n/it.json';
import {
  GUIDE_PAGES,
  GuidePageId,
  PageGuideComponent,
} from './page-guide.component';

type GuideSection = {
  TITLE: string;
  INTRO: string;
  FIELDS: string[];
  ROLES: string[];
  DATA: string[];
  STEPS: string[];
  TIPS: string[];
};

type GuideCatalog = {
  BUTTON: string;
  STEPS_TITLE: string;
  TIPS_TITLE: string;
  [section: string]: unknown;
};

const GUIDE_METADATA_KEYS = [
  'BUTTON',
  'STEPS_TITLE',
  'TIPS_TITLE',
  'FIELDS_TITLE',
  'ROLES_TITLE',
  'DATA_TITLE',
];
const PAGE_IDS = Object.keys(GUIDE_PAGES) as GuidePageId[];

describe('PageGuideComponent', () => {
  let translate: TranslateService;

  const createGuide = (page: GuidePageId): ComponentFixture<PageGuideComponent> => {
    const fixture = TestBed.createComponent(PageGuideComponent);
    fixture.componentRef.setInput('page', page);
    fixture.detectChanges();
    return fixture;
  };

  const buttonFor = (fixture: ComponentFixture<PageGuideComponent>): HTMLButtonElement =>
    fixture.nativeElement.querySelector('button') as HTMLButtonElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [PageGuideComponent],
      providers: [provideTranslateService()],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', enMessages);
    translate.setTranslation('it', itMessages);
    await firstValueFrom(translate.use('en'));
  });

  it('starts collapsed and toggles an accessible, labelled card', () => {
    const fixture = createGuide('dashboard');
    const button = buttonFor(fixture);

    expect(fixture.nativeElement.querySelector('[role="region"]')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.hasAttribute('aria-controls')).toBeFalse();

    button.click();
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector(
      '[role="region"]',
    ) as HTMLElement;
    const heading = card.querySelector('h2') as HTMLHeadingElement;
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(
      'page-guide-dashboard-card',
    );
    expect(card.id).toBe('page-guide-dashboard-card');
    expect(heading.id).toBe('page-guide-dashboard-heading');
    expect(card.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent?.trim()).toBe(enMessages.GUIDE.DASHBOARD.TITLE);
    expect(card.querySelectorAll('h3').length).toBe(5);
    expect(card.querySelectorAll('ol > li').length).toBe(
      enMessages.GUIDE.DASHBOARD.STEPS.length,
    );
    expect(card.querySelectorAll('ul > li').length).toBe(
      enMessages.GUIDE.DASHBOARD.FIELDS.length +
        enMessages.GUIDE.DASHBOARD.ROLES.length +
        enMessages.GUIDE.DASHBOARD.DATA.length +
        enMessages.GUIDE.DASHBOARD.TIPS.length,
    );

    button.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="region"]')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.hasAttribute('aria-controls')).toBeFalse();
  });

  it('keeps visibility local and shows the requested page content', () => {
    const dashboard = createGuide('dashboard');
    const feeds = createGuide('feeds');

    buttonFor(dashboard).click();
    dashboard.detectChanges();

    expect(dashboard.nativeElement.querySelector('[role="region"]')).not.toBeNull();
    expect(fixtureCardTitle(dashboard)).toBe(
      enMessages.GUIDE.DASHBOARD.TITLE,
    );
    expect(feeds.nativeElement.querySelector('[role="region"]')).toBeNull();

    buttonFor(feeds).click();
    feeds.detectChanges();

    expect(fixtureCardTitle(feeds)).toBe(enMessages.GUIDE.FEEDS.TITLE);
    expect(fixtureCardTitle(dashboard)).toBe(
      enMessages.GUIDE.DASHBOARD.TITLE,
    );
  });

  it('keeps focus on the trigger while toggling', () => {
    const fixture = createGuide('loading');
    const button = buttonFor(fixture);

    button.focus();
    button.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(button);
    expect(fixture.nativeElement.querySelector('[role="region"]')).not.toBeNull();

    button.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(button);
    expect(fixture.nativeElement.querySelector('[role="region"]')).toBeNull();
  });

  it('updates the open card in place when the language changes', async () => {
    const fixture = createGuide('inventory');
    buttonFor(fixture).click();
    fixture.detectChanges();

    const cardBefore = fixture.nativeElement.querySelector(
      '[role="region"]',
    ) as HTMLElement;

    await firstValueFrom(translate.use('it'));
    fixture.detectChanges();

    const cardAfter = fixture.nativeElement.querySelector(
      '[role="region"]',
    ) as HTMLElement;
    expect(cardAfter).toBe(cardBefore);
    expect(cardAfter.querySelector('h2')?.textContent?.trim()).toBe(
      itMessages.GUIDE.INVENTORY.TITLE,
    );
    expect(cardAfter.querySelector('.guide-intro')?.textContent?.trim()).toBe(
      itMessages.GUIDE.INVENTORY.INTRO,
    );
    expect(
      Array.from(cardAfter.querySelectorAll('ol > li')).map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual(itMessages.GUIDE.INVENTORY.STEPS);
    expect(
      Array.from(cardAfter.querySelectorAll('ul > li')).map((item) =>
        item.textContent?.trim(),
      ),
    ).toEqual([
      ...itMessages.GUIDE.INVENTORY.FIELDS,
      ...itMessages.GUIDE.INVENTORY.ROLES,
      ...itMessages.GUIDE.INVENTORY.DATA,
      ...itMessages.GUIDE.INVENTORY.TIPS,
    ]);
    expect(buttonFor(fixture).getAttribute('aria-expanded')).toBe('true');
  });

  it('wraps without horizontal overflow in a narrow auth-sized container', () => {
    const fixture = createGuide('dashboard');
    const host = document.createElement('div');
    host.style.width = '240px';
    host.style.display = 'block';
    fixture.nativeElement.style.display = 'block';
    document.body.appendChild(host);
    host.appendChild(fixture.nativeElement);

    try {
      buttonFor(fixture).click();
      fixture.detectChanges();
      expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
      expect(
        host.querySelector('[role="region"]')?.getBoundingClientRect().width,
      ).toBeLessThanOrEqual(240);
    } finally {
      host.remove();
    }
  });
});

describe('Page guide copy', () => {
  const catalogs: Array<[string, GuideCatalog]> = [
    ['en', enMessages.GUIDE as GuideCatalog],
    ['it', itMessages.GUIDE as GuideCatalog],
  ];

  it('defines every declared page, with no orphan sections', () => {
    for (const [locale, guide] of catalogs) {
      const declared = PAGE_IDS.map((id) => GUIDE_PAGES[id].split('.').pop()!);
      const sections = Object.keys(guide).filter(
        (key) => typeof guide[key] !== 'string',
      );
      expect(
        Object.keys(guide)
          .filter((key) => typeof guide[key] === 'string')
          .sort(),
      )
        .withContext(`${locale} guide metadata`)
        .toEqual([...GUIDE_METADATA_KEYS].sort());
      expect(sections.sort())
        .withContext(`${locale} page sections`)
        .toEqual(declared.sort());
    }
  });

  it('has non-empty, matching copy in both languages', () => {
    for (const [locale, guide] of catalogs) {
      for (const key of GUIDE_METADATA_KEYS) {
        expect(nonEmptyString(guide[key]))
          .withContext(`${locale} GUIDE.${key}`)
          .toBeTrue();
      }
    }

    for (const page of PAGE_IDS) {
      const sectionKey = GUIDE_PAGES[page].split('.').pop()!;
      const enSection = enMessages.GUIDE[
        sectionKey as keyof typeof enMessages.GUIDE
      ] as GuideSection;
      const itSection = itMessages.GUIDE[
        sectionKey as keyof typeof itMessages.GUIDE
      ] as GuideSection;

      for (const [locale, section] of [
        ['en', enSection],
        ['it', itSection],
      ] as Array<[string, GuideSection]>) {
        expect(nonEmptyString(section.TITLE))
          .withContext(`${locale} ${sectionKey}.TITLE`)
          .toBeTrue();
        expect(nonEmptyString(section.INTRO))
          .withContext(`${locale} ${sectionKey}.INTRO`)
          .toBeTrue();
        for (const field of [
          'FIELDS',
          'ROLES',
          'DATA',
          'STEPS',
          'TIPS',
        ] as const) {
          expect(Array.isArray(section[field]))
            .withContext(`${locale} ${sectionKey}.${field}`)
            .toBeTrue();
          expect(section[field].length)
            .withContext(`${locale} ${sectionKey}.${field} length`)
            .toBeGreaterThan(0);
          section[field].forEach((entry, index) => {
            expect(nonEmptyString(entry))
              .withContext(`${locale} ${sectionKey}.${field}[${index}]`)
              .toBeTrue();
          });
        }
      }

      for (const field of [
        'FIELDS',
        'ROLES',
        'DATA',
        'STEPS',
        'TIPS',
      ] as const) {
        expect(itSection[field].length)
          .withContext(`${page} ${field} count`)
          .toBe(enSection[field].length);
      }
    }
  });
});

function fixtureCardTitle(
  fixture: ComponentFixture<PageGuideComponent>,
): string {
  return (
    fixture.nativeElement.querySelector('[role="region"] h2') as HTMLElement
  ).textContent!.trim();
}

function nonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}
