import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UntilDestroy, untilDestroyed } from '@ngneat/until-destroy';
import { BehaviorSubject, combineLatest, distinctUntilChanged, filter, map, Observable } from 'rxjs';
import { FirebaseGuestbookV2, GuestbookEntry } from '../../../shared/models/firebase-data';
import { FirebaseService } from '../../../shared/services/firebase.service';
import { TranslationService } from '../../../shared/services/translation.service';
import { cloneDeep, countBy, isEqual } from 'lodash-es';
import { Timestamp } from '@firebase/firestore';

const ALL_LANGUAGES = 'all';
// Reviews shorter than this are mostly booking.com's automatic score labels ("Exceptional"); they go last.
const MIN_TEXT_LENGTH = 40;
// Languages shown as chips before the "more languages" toggle.
const VISIBLE_LANGUAGES = 5;
// Reviews longer than this get a smaller font; longer than CLAMP_LENGTH are cut off with "read more".
const LONG_LENGTH = 220;
const CLAMP_LENGTH = 450;

interface LanguageFilter {
  language: string;
  count: number;
}

const hasText = (entry: GuestbookEntry) => entry.comments.trim().length >= MIN_TEXT_LENGTH;

@UntilDestroy()
@Component({
  selector: 'app-guestbook',
  templateUrl: './guestbook.component.html',
  styleUrls: ['./guestbook.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false
})
export class GuestbookComponent {
  readonly allLanguages = ALL_LANGUAGES;
  readonly longLength = LONG_LENGTH;
  readonly clampLength = CLAMP_LENGTH;

  private _entries$ = new BehaviorSubject<GuestbookEntry[]>([]);
  private _selectedLanguage$ = new BehaviorSubject<string>(ALL_LANGUAGES);
  private _entryIndex$ = new BehaviorSubject<number>(0);
  private _showAllLanguages$ = new BehaviorSubject<boolean>(false);
  private _expanded$ = new BehaviorSubject<boolean>(false);
  private _languageNames = new Map<string, Intl.DisplayNames | null>();

  readonly selectedLanguage$ = this._selectedLanguage$.asObservable();
  readonly showAllLanguages$ = this._showAllLanguages$.asObservable();
  readonly expanded$ = this._expanded$.asObservable();

  readonly siteLanguage$: Observable<string> = this._translationService.currentLanguage$.pipe(
    map(language => language.code)
  );

  private readonly languageFilters$: Observable<LanguageFilter[]> = this._entries$.pipe(map(entries => {
    const languageDictionary = countBy(entries.map(entry => entry.language));
    const filters = Object.keys(languageDictionary).map(language => ({
      language,
      count: languageDictionary[language]
    }));
    filters.sort((a, b) => b.count - a.count);
    return filters;
  }));

  readonly totalCount$ = this._entries$.pipe(map(entries => entries.length));

  readonly hiddenLanguageCount$ = this.languageFilters$.pipe(
    map(filters => Math.max(0, filters.length - VISIBLE_LANGUAGES))
  );

  // The top languages, plus the selected one if it is further down the list.
  readonly visibleLanguageFilters$: Observable<LanguageFilter[]> = combineLatest([
    this.languageFilters$, this._showAllLanguages$, this._selectedLanguage$
  ]).pipe(map(([filters, showAll, selected]) => showAll
    ? filters
    : filters.filter((f, index) => index < VISIBLE_LANGUAGES || f.language === selected)));

  private readonly filteredEntries$: Observable<GuestbookEntry[]> = combineLatest([
    this._entries$, this._selectedLanguage$
  ]).pipe(map(([entries, language]) =>
    language === ALL_LANGUAGES ? entries : entries.filter(entry => entry.language === language)));

  readonly currentEntry$: Observable<GuestbookEntry | undefined> = combineLatest([
    this.filteredEntries$, this._entryIndex$
  ]).pipe(map(([entries, index]) => entries.length ? entries[index % entries.length] : undefined));

  constructor(private _firebaseService: FirebaseService,
              private _translationService: TranslationService) {
    this._firebaseService.guestbookDataV2$.pipe(
      filter(data => !!data),
      untilDestroyed(this),
      distinctUntilChanged((data1, data2) => isEqual(data1, data2)))
      .subscribe(data => this.updateData(data));
  }

  // Language names come from the browser, so a new review language never shows up untranslated.
  languageName(code: string, siteLanguage: string): string {
    if (!this._languageNames.has(siteLanguage)) {
      let displayNames: Intl.DisplayNames | null = null;
      try {
        displayNames = new Intl.DisplayNames([siteLanguage], {type: 'language'});
      } catch {
        // Intl.DisplayNames unsupported: fall back to the language code below.
      }
      this._languageNames.set(siteLanguage, displayNames);
    }
    const name = this._languageNames.get(siteLanguage)?.of(code);
    return name && name !== code
      ? name.charAt(0).toLocaleUpperCase(siteLanguage) + name.slice(1)
      : code.toUpperCase();
  }

  stars(entry: GuestbookEntry): string {
    return '★'.repeat(Math.max(1, Math.min(5, Math.round(entry.rating))));
  }

  selectLanguage(language: string): void {
    this._selectedLanguage$.next(language);
    this._entryIndex$.next(0);
    this._expanded$.next(false);
  }

  toggleAllLanguages(): void {
    this._showAllLanguages$.next(!this._showAllLanguages$.getValue());
  }

  toggleExpanded(): void {
    this._expanded$.next(!this._expanded$.getValue());
  }

  prevEntry(): void {
    this.changeSelected(-1);
  }

  nextEntry(): void {
    this.changeSelected(1);
  }

  private changeSelected(indexOffset: number): void {
    const selectedLanguage = this._selectedLanguage$.getValue();
    const entries = this._entries$.getValue();
    const amountOfEntries = selectedLanguage === ALL_LANGUAGES
      ? entries.length
      : entries.filter(entry => entry.language === selectedLanguage).length;
    if (amountOfEntries === 0) {
      return;
    }
    const nextIndex = this._entryIndex$.getValue() + indexOffset;
    this._entryIndex$.next(((nextIndex % amountOfEntries) + amountOfEntries) % amountOfEntries);
    this._expanded$.next(false);
  }

  // Reviews with real text first, each group newest first.
  private guestbookEntryComparator = (entry1: GuestbookEntry, entry2: GuestbookEntry) => {
    const textOrder = Number(hasText(entry2)) - Number(hasText(entry1));
    return textOrder || (<Timestamp>entry2.createdAt).toMillis() - (<Timestamp>entry1.createdAt).toMillis();
  };

  private updateData(data: FirebaseGuestbookV2): void {
    const entries: GuestbookEntry[] = cloneDeep(data.entries);
    entries.sort((entry1, entry2) => this.guestbookEntryComparator(entry1, entry2));
    this._entries$.next(entries);
    this._entryIndex$.next(0);
    this._expanded$.next(false);
  }
}
