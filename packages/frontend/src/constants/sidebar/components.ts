import { SettingsSidebar } from '~/containers/sidebars/ProfileSidebar';
import { ShelfSidebar } from '~/containers/sidebars/ShelfSidebar';
import { TagSidebar } from '~/containers/sidebars/TagSidebar';

import { SidebarName } from './index';

export const sidebarComponents = {
  [SidebarName.Settings]: SettingsSidebar,
  [SidebarName.Tag]: TagSidebar,
  [SidebarName.Shelf]: ShelfSidebar,
};

export type SidebarComponents = typeof sidebarComponents;
