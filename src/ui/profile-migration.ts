import { getDisplayLocale as getLocale } from '../i18n';
import type { ProfileMigrationInfo } from '../save/profile-migrate';
import copy from '../i18n/profiles/profile-migration.json';

export const profileMigrationNotice = (info: ProfileMigrationInfo) =>
  copy.loaded[getLocale()].replace('{from}', info.from).replace('{to}', info.to);
