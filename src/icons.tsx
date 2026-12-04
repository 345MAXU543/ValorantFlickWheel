import React from "react";
import {
  Activity,
  AppWindow,
  Bookmark,
  Bot,
  Calculator,
  Calendar,
  Camera,
  Check,
  Clipboard,
  Code2,
  Command,
  Compass,
  Cpu,
  Download,
  FileText,
  Film,
  Flame,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDrive,
  Headphones,
  Home,
  Image,
  Keyboard,
  Layers,
  Link,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  Monitor,
  MousePointer,
  Music,
  Palette,
  Pause,
  Play,
  Power,
  Rocket,
  Scissors,
  Search,
  Settings,
  Shield,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { SlotIcon } from "./types";

export const ICON_LIBRARY: Record<string, { label: string; Icon: LucideIcon }> = {
  Terminal: { label: "終端機", Icon: Terminal },
  Code2: { label: "程式碼", Icon: Code2 },
  Globe: { label: "瀏覽器", Icon: Globe },
  Compass: { label: "探索", Icon: Compass },
  FolderOpen: { label: "資料夾", Icon: FolderOpen },
  FileText: { label: "記事本", Icon: FileText },
  Calculator: { label: "計算機", Icon: Calculator },
  Camera: { label: "截圖", Icon: Camera },
  Scissors: { label: "剪取", Icon: Scissors },
  Clipboard: { label: "剪貼簿", Icon: Clipboard },
  Play: { label: "播放", Icon: Play },
  Pause: { label: "暫停", Icon: Pause },
  SkipForward: { label: "下一首", Icon: SkipForward },
  SkipBack: { label: "上一首", Icon: SkipBack },
  Music: { label: "音樂", Icon: Music },
  Headphones: { label: "耳機", Icon: Headphones },
  Volume2: { label: "音量", Icon: Volume2 },
  VolumeX: { label: "靜音", Icon: VolumeX },
  Mic: { label: "麥克風", Icon: Mic },
  Video: { label: "影片", Icon: Video },
  Film: { label: "剪輯", Icon: Film },
  Image: { label: "圖片", Icon: Image },
  Palette: { label: "繪圖", Icon: Palette },
  Gamepad2: { label: "遊戲", Icon: Gamepad2 },
  Monitor: { label: "螢幕", Icon: Monitor },
  AppWindow: { label: "視窗", Icon: AppWindow },
  Keyboard: { label: "快捷鍵", Icon: Keyboard },
  Command: { label: "指令", Icon: Command },
  MousePointer: { label: "游標", Icon: MousePointer },
  Search: { label: "搜尋", Icon: Search },
  Settings: { label: "設定", Icon: Settings },
  Sliders: { label: "調整", Icon: Sliders },
  Wrench: { label: "工具", Icon: Wrench },
  Zap: { label: "閃電", Icon: Zap },
  Flame: { label: "熱門", Icon: Flame },
  Rocket: { label: "啟動", Icon: Rocket },
  Sparkles: { label: "魔法", Icon: Sparkles },
  Bot: { label: "AI 助手", Icon: Bot },
  MessageSquare: { label: "聊天", Icon: MessageSquare },
  Mail: { label: "郵件", Icon: Mail },
  Calendar: { label: "行事曆", Icon: Calendar },
  Bookmark: { label: "書籤", Icon: Bookmark },
  Link: { label: "連結", Icon: Link },
  Download: { label: "下載", Icon: Download },
  HardDrive: { label: "磁碟", Icon: HardDrive },
  Cpu: { label: "效能", Icon: Cpu },
  Activity: { label: "監控", Icon: Activity },
  Wifi: { label: "網路", Icon: Wifi },
  Shield: { label: "安全", Icon: Shield },
  Lock: { label: "鎖定", Icon: Lock },
  Power: { label: "電源", Icon: Power },
  Trash2: { label: "清理", Icon: Trash2 },
  Layers: { label: "視圖", Icon: Layers },
  Home: { label: "首頁", Icon: Home },
  Star: { label: "最愛", Icon: Star },
  Check: { label: "確認", Icon: Check },
};

export const ICON_KEYS = Object.keys(ICON_LIBRARY);

export const SlotIconView: React.FC<{
  icon: SlotIcon;
  size?: number;
  color?: string;
  className?: string;
}> = ({ icon, size = 28, color = "currentColor", className }) => {
  if (icon.kind === "image" && icon.value) {
    return (
      <img
        src={icon.value}
        alt=""
        draggable={false}
        className={className}
        style={{
          width: size,
          height: size,
          objectFit: "contain",
          borderRadius: 6,
          pointerEvents: "none",
        }}
      />
    );
  }

  const entry = ICON_LIBRARY[icon.value] ?? ICON_LIBRARY.Zap;
  const IconComp = entry.Icon;
  return (
    <IconComp
      size={size}
      color={color}
      strokeWidth={2}
      className={className}
      style={{ pointerEvents: "none" }}
    />
  );
};
