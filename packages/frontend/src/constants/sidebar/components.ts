import { SettingsSidebar } from '~/containers/sidebars/ProfileSidebar';
import { ShelfBookSidebar } from '~/containers/sidebars/ShelfBookSidebar';
import { TagSidebar } from '~/containers/sidebars/TagSidebar';

import { SidebarName } from './index';

export const sidebarComponents = {
  [SidebarName.Settings]: SettingsSidebar,
  [SidebarName.Tag]: TagSidebar,
  [SidebarName.ShelfBook]: ShelfBookSidebar,
};

export type SidebarComponents = typeof sidebarComponents;
