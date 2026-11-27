import { getLocale } from '../i18n/index';

const COPY = {
  ko: {
    settingsSummary: '화면 설정과 리그, 구단 표시 명칭은 이 기기에 저장됩니다. 진행 상황과 창단 시 정한 구단 이름은 저장 파일에 보관됩니다.',
    settingsScreens: '화면(밝기, 글자 크기, 능력치 색), 게임(난이도, 튜토리얼), 구단 이름, 저장, 정보를 한곳에서 확인하고 설정합니다.',
    matchStory: '기록지와 문자중계의 득점 장면을 바탕으로 기사를 작성합니다.',
  },
  en: {
    settingsSummary: 'Display settings and league/club display names stay on this device. Game progress and the club name chosen at founding are kept in your saves.',
    settingsScreens: 'Manage display options (brightness, text size and rating colors), game options (difficulty and tutorial), club names, saves and game information here.',
    matchStory: 'Articles are written from the box score and scoring plays in the game commentary.',
  },
  ja: {
    settingsSummary: '画面設定とリーグ・球団の表示名はこの端末に保存されます。ゲームの進行状況と創設時に決めた球団名はセーブデータに保存されます。',
    settingsScreens: '画面（明るさ・文字サイズ・能力値の色）、ゲーム（難易度・チュートリアル）、球団名、セーブ、ゲーム情報をまとめて確認・設定できます。',
    matchStory: 'スコアブックと文字実況の得点場面をもとに記事を作成します。',
  },
};
export const steamCopy = (key: keyof typeof COPY.ko) => COPY[getLocale()][key];
