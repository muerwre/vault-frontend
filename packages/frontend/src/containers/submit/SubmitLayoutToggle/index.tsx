import { ReactNode, useEffect } from 'react';

import {
  GalleryHorizontalEndIcon,
  LayoutPanelLeftIcon,
  NewspaperIcon,
  PanelsRightBottomIcon,
  SquareSparklesIcon,
} from 'lucide-react';

import { HorizontalMenu } from '~/components/menu/HorizontalMenu';
import { NODE_LAYOUTS, NODE_TYPES, NodeLayout } from '~/constants/node';
import { useNodeFormContext } from '~/hooks/node/useNodeFormFormik';
import { useUploaderContext } from '~/utils/context/UploaderContextProvider';

import styles from './styles.module.scss';

interface Option {
  layout: NodeLayout;
  label: string;
  icon: ReactNode;
  hint: string;
}

const AUDIO_OPTIONS: Option[] = [
  {
    layout: NODE_LAYOUTS.POST,
    label: 'Пост',
    icon: <PanelsRightBottomIcon size={20} />,
    hint: 'Обычный пост: обложка сверху, песни и комментарии под ней',
  },
  {
    layout: NODE_LAYOUTS.AURA,
    label: 'Аура',
    icon: <SquareSparklesIcon size={20} />,
    hint: 'Обложки сменяют друг друга на фоне страницы, а песни и комментарии лежат поверх',
  },
];

const TEXT_OPTIONS: Option[] = [
  {
    layout: NODE_LAYOUTS.POST,
    label: 'Компакт',
    icon: <PanelsRightBottomIcon size={20} />,
    hint: 'Текст стоит над комментариями, сбоку от них панель',
  },
  {
    layout: NODE_LAYOUTS.FULL,
    label: 'Фулл',
    icon: <NewspaperIcon size={20} />,
    hint: 'Заголовок и текст во всю ширину, комментарии и панель под ними',
  },
];

const IMAGE_OPTIONS: Option[] = [
  {
    layout: NODE_LAYOUTS.POST,
    label: 'Слайдер',
    icon: <GalleryHorizontalEndIcon size={20} className={styles.mirrored} />,
    hint: 'Фотографии листаются по одной',
  },
  {
    layout: NODE_LAYOUTS.GRID,
    label: 'Сетка',
    icon: <LayoutPanelLeftIcon size={20} />,
    hint: 'Все фотографии видны сразу, по клику открываются на весь экран',
  },
];

const OPTIONS: Record<string, Option[]> = {
  [NODE_TYPES.AUDIO]: AUDIO_OPTIONS,
  [NODE_TYPES.TEXT]: TEXT_OPTIONS,
  [NODE_TYPES.IMAGE]: IMAGE_OPTIONS,
};

/** Whether nodes of this type have more than one layout to pick from. */
const hasLayoutOptions = (type: string) => type in OPTIONS;

interface Props {
  type: string;
}

/**
 * Picks how a node's page looks. A song node is a regular post or an aura
 * with the photos sliding behind it; aura needs a photo and falls back to a
 * post when the last one is removed. A text node is compact or full width.
 * A photo node is a slider or a grid.
 */
const SubmitLayoutToggle = ({ type }: Props) => {
  const { values, setFieldValue } = useNodeFormContext();
  const { filesImages } = useUploaderContext()!;

  const isAudio = type === NODE_TYPES.AUDIO;
  const options = OPTIONS[type] ?? [];
  const hasImages = filesImages.length > 0;
  const current = options.some((it) => it.layout === values.settings?.layout)
    ? values.settings?.layout
    : NODE_LAYOUTS.POST;
  const isAura = isAudio && current === NODE_LAYOUTS.AURA;

  const setLayout = (layout: NodeLayout) =>
    setFieldValue('settings', { ...values.settings, layout });

  useEffect(() => {
    if (isAura && !hasImages) {
      setLayout(NODE_LAYOUTS.POST);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAura, hasImages]);

  const needsImages = (layout: NodeLayout) =>
    layout === NODE_LAYOUTS.AURA && !hasImages;

  const hint =
    isAudio && !hasImages
      ? 'Для ауры нужна хотя бы одна обложка'
      : options.find((it) => it.layout === current)?.hint;

  return (
    <div className={styles.wrap}>
      <HorizontalMenu>
        {options.map((option) => (
          <HorizontalMenu.Item
            key={option.layout}
            icon={option.icon}
            active={current === option.layout}
            disabled={needsImages(option.layout)}
            onClick={() => setLayout(option.layout)}
            title={
              needsImages(option.layout)
                ? 'Сначала добавьте обложку'
                : undefined
            }
            stretchy
            vertical
          >
            {option.label}
          </HorizontalMenu.Item>
        ))}
      </HorizontalMenu>

      <div className={styles.hint}>{hint}</div>
    </div>
  );
};

export { SubmitLayoutToggle, hasLayoutOptions };
