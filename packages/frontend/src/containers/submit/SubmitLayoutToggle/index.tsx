import { FC, ReactNode, useEffect } from 'react';

import {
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

interface Props {
  type: string;
}

/**
 * Picks how a node's page looks. A song node is a regular post or an aura
 * with the photos sliding behind it; aura needs a photo and falls back to a
 * post when the last one is removed. A text node is compact or full width.
 */
const SubmitLayoutToggle: FC<Props> = ({ type }) => {
  const { values, setFieldValue } = useNodeFormContext();
  const { filesImages } = useUploaderContext()!;

  const isAudio = type === NODE_TYPES.AUDIO;
  const options = isAudio ? AUDIO_OPTIONS : TEXT_OPTIONS;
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

export { SubmitLayoutToggle };
