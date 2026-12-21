// ohmtools/design: shadcn/src/components/ohmtools/popup.tsx (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps } from "react";
import { ResponsiveAlertDialog } from "@/components/ohmtools/responsive-alert-dialog";
import { ResponsiveDialog } from "@/components/ohmtools/responsive-dialog";
import {
  ResponsiveMenu,
  ResponsiveMenuGroup,
  ResponsiveMenuItem,
  ResponsiveMenuSeparator,
} from "@/components/ohmtools/responsive-menu";
import { ResponsivePopover } from "@/components/ohmtools/responsive-popover";
import { ResponsiveSelect } from "@/components/ohmtools/responsive-select";

export type PopupProps<Value extends string = string> =
  | ({ kind: "menu" } & ComponentProps<typeof ResponsiveMenu>)
  | ({ kind: "popover" } & ComponentProps<typeof ResponsivePopover>)
  | ({ kind: "dialog" } & ComponentProps<typeof ResponsiveDialog>)
  | ({ kind: "question" } & ComponentProps<typeof ResponsiveAlertDialog>)
  | ({ kind: "select" } & Parameters<typeof ResponsiveSelect<Value>>[0]);

export function Popup<Value extends string = string>(props: PopupProps<Value>) {
  switch (props.kind) {
    case "menu": {
      const { kind, ...rest } = props;
      return <ResponsiveMenu {...rest} />;
    }
    case "popover": {
      const { kind, ...rest } = props;
      return <ResponsivePopover {...rest} />;
    }
    case "dialog": {
      const { kind, ...rest } = props;
      return <ResponsiveDialog {...rest} />;
    }
    case "question": {
      const { kind, ...rest } = props;
      return <ResponsiveAlertDialog {...rest} />;
    }
    case "select": {
      const { kind, ...rest } = props;
      return <ResponsiveSelect<Value> {...rest} />;
    }
  }
}

export const PopupItem = ResponsiveMenuItem;
export const PopupSeparator = ResponsiveMenuSeparator;
export const PopupGroup = ResponsiveMenuGroup;
