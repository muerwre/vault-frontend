import {
  acceptCompletion,
  autocompletion,
  Completion,
  CompletionContext,
  CompletionResult,
  completionKeymap,
  startCompletion,
} from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import { Extension, Prec } from '@codemirror/state';
import { EditorView, keymap, showTooltip, tooltips } from '@codemirror/view';

import { apiSuggestUsers } from '~/api/auth';
import { ApiSuggestUsersResult, ApiUserSuggestion } from '~/api/auth/types';
import { imagePresets } from '~/constants/urls';
import { getMOBXStore } from '~/store';
import { getURLFromString } from '~/utils/dom';
import { formatUsername } from '~/utils/user';

import styles from '../../styles.module.scss';

/**
 * A mention being typed. Narrower than what `formatTextClickableUsernames`
 * links: a mark right after a Cyrillic letter is rather a closing
 * strikethrough, and a tilde before a number an "about".
 */
const MENTION = /(?:^|[^\wа-яё@~/-])(@[\wа-яё-]*|~(?!\d)[\wа-яё-]*)$/i;

/** The rest of a name the caret is in the middle of. */
const NAME_TAIL = /^[\wа-яё-]*/i;

interface MentionCompletion extends Completion {
  photo: string;
}

const isInCode = ({ state, pos }: CompletionContext): boolean => {
  for (
    let node: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(
      state,
    ).resolveInner(pos, -1);
    node;
    node = node.parent
  ) {
    if (/Code/.test(node.name)) {
      return true;
    }
  }

  return false;
};

/** The mention at the caret: its range and the name typed so far. */
const getMention = ({ state, pos }: CompletionContext) => {
  const line = state.doc.lineAt(pos);
  const typed = MENTION.exec(state.sliceDoc(line.from, pos))?.[1];

  if (!typed) {
    return null;
  }

  const [tail] = NAME_TAIL.exec(state.sliceDoc(pos, line.to)) ?? [''];

  return {
    from: pos - typed.length,
    to: pos + tail.length,
    search: typed.slice(1).toLocaleLowerCase(),
  };
};

/** 0 for an exact match, 1 for a beginning, 2 for any other part, or -1. */
const rankName = (name: string, search: string): number => {
  if (name === search) {
    return 0;
  }

  if (name.startsWith(search)) {
    return 1;
  }

  return name.includes(search) ? 2 : -1;
};

/** Narrows users to a longer search, in the order the server would use. */
const narrowUsers = (
  users: ApiUserSuggestion[],
  search: string,
): ApiUserSuggestion[] =>
  users
    .map((user) => {
      const ranks = [user.username, ...(user.former ?? [])]
        .map((name) => rankName(name.toLocaleLowerCase(), search))
        .filter((rank) => rank >= 0);

      return { user, rank: ranks.length ? Math.min(...ranks) : -1 };
    })
    .filter(({ rank }) => rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map(({ user }) => user);

/** The former username is named only when the current one doesn't match. */
const toCompletion = (
  { username, former = [], photo }: ApiUserSuggestion,
  search: string,
): MentionCompletion => {
  const label = username.toLocaleLowerCase();
  const matched = former
    .map((name) => name.toLocaleLowerCase())
    .filter((name) => name.includes(search))
    .sort((a, b) => rankName(a, search) - rankName(b, search));

  return {
    label,
    detail: label.includes(search) ? undefined : matched[0],
    apply: formatUsername(username),
    photo,
  };
};

const toResult = (
  { from, to, search }: NonNullable<ReturnType<typeof getMention>>,
  { users, complete }: ApiSuggestUsersResult,
): CompletionResult => ({
  from,
  to,
  // matched and sorted already, former names included
  filter: false,
  options: users.map((user) => toCompletion(user, search)),
  // With everyone who matches at hand, typing on narrows the list at once.
  // Null asks the server again.
  update: (_current, _from, _to, context) => {
    const next = getMention(context);

    return complete && next?.search.startsWith(search)
      ? toResult(next, { users: narrowUsers(users, next.search), complete })
      : null;
  },
});

/**
 * Suggests users for `@name`, and for the older `~name`. A former username
 * finds its owner, and what gets inserted is always the current one, as
 * `@name`.
 */
const suggestMentions = async (
  context: CompletionContext,
): Promise<CompletionResult | null> => {
  const mention = getMention(context);
  const isFocused = () => !context.view || context.view.hasFocus;

  // guests may type a comment too, but the lookup would answer them with 401
  if (
    !mention ||
    !isFocused() ||
    !getMOBXStore().auth.isUser ||
    isInCode(context)
  ) {
    return null;
  }

  try {
    const found = await apiSuggestUsers(mention.search);

    // a list opened after leaving the editor would have nothing to close it
    return isFocused() ? toResult(mention, found) : null;
  } catch {
    return null;
  }
};

const renderAvatar = (completion: Completion): Node => {
  const avatar = document.createElement('span');
  const url =
    getURLFromString(
      (completion as MentionCompletion).photo,
      imagePresets.avatar,
    ) || '/images/john_doe.svg';

  avatar.style.backgroundImage = `url(${JSON.stringify(url)})`;
  avatar.className = styles.mention_avatar;

  return avatar;
};

/**
 * Dialogs close when Escape is released, by which time the list it was
 * pressed for is gone. Keeps that release from them.
 */
const keepEscape = (): Extension => {
  let closedList = false;

  return Prec.highest(
    EditorView.domEventHandlers({
      keydown: (event, view) => {
        if (event.key === 'Escape' && !event.repeat) {
          closedList = view.state.facet(showTooltip).some(Boolean);
        }

        return false;
      },
      keyup: (event) => {
        if (event.key === 'Escape' && closedList) {
          closedList = false;
          event.stopPropagation();
        }

        return false;
      },
    }),
  );
};

export const mentions = (): Extension => [
  keepEscape(),
  autocompletion({
    override: [suggestMentions],
    icons: false,
    defaultKeymap: false,
    // a debounce: typing on starts the wait over
    activateOnTypingDelay: 200,
    tooltipClass: () => styles.mentions,
    addToOptions: [{ render: renderAvatar, position: 20 }],
  }),
  Prec.highest(
    keymap.of([
      // the list opens by itself, and the keys to open it type accents on Mac
      ...completionKeymap.filter(({ run }) => run !== startCompletion),
      { key: 'Tab', run: acceptCompletion },
    ]),
  ),
  // outside the editor, whose containers clip what sticks out
  tooltips({ parent: document.body }),
];
