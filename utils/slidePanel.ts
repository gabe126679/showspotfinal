// Shared sizing for the swipe-up panel used on public artist / band / venue profiles and the show bill.
// Everything is worked out from the real screen size and safe areas, so it fits any iPhone
// (the old numbers were hand-tuned for one iPhone 16 and left gaps on other phones).
import { Dimensions } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
export const SAFE_TOP = initialWindowMetrics?.insets.top ?? 47;
const SAFE_BOTTOM = initialWindowMetrics?.insets.bottom ?? 34;

/** Height of the ShowSpot header bar below the status bar. */
export const PANEL_HEADER_HEIGHT = 85;
/** Style for the absolutely positioned box that holds <ShowSpotHeader>: exactly status bar + header, nothing more. */
export const headerBoxStyle = { height: SAFE_TOP + PANEL_HEADER_HEIGHT, overflow: 'hidden' as const };
/** How much of the closed panel (handle + name) peeks above the bottom of the screen. */
export const PANEL_PEEK = 84;
/** Minimum panel header height so the closed panel shows only the header, never its white body. */
export const PANEL_HEADER_MIN_HEIGHT = PANEL_PEEK + SAFE_BOTTOM;
/** Height of one accordion row (Songs, Shows, ...) inside the panel. */
export const PANEL_ROW_HEIGHT = 58;

/**
 * @param panelTop the panel's own `top` style value (before translateY)
 * @returns translate values for closed/open and the photo size that meets the closed panel exactly
 */
export function publicPanelMetrics(panelTop: number) {
  const headerBottom = SAFE_TOP + PANEL_HEADER_HEIGHT;
  const collapsedScreenTop = SCREEN_HEIGHT - SAFE_BOTTOM - PANEL_PEEK;
  return {
    COLLAPSED_TRANSLATE_Y: collapsedScreenTop - SAFE_TOP - panelTop,
    // open panel stops right under the header instead of leaving a strip of photo
    EXPANDED_TRANSLATE_Y: PANEL_HEADER_HEIGHT - panelTop,
    // photo runs from the header down behind the rounded top of the closed panel
    IMAGE_SECTION_HEIGHT: collapsedScreenTop - headerBottom + 28,
  };
}

/**
 * marginTop for the photo so it starts exactly under the header.
 * @param containerPaddingTop the screen container's own paddingTop (these screens use 44 on iOS)
 */
export function imageMarginTop(containerPaddingTop: number) {
  return SAFE_TOP + PANEL_HEADER_HEIGHT - containerPaddingTop;
}

/**
 * Makes the closed panel's header reach the bottom of the screen on every phone.
 * Measures where the header really sits when the panel is closed (on mount) and sets its
 * minimum height to fill the rest of the screen, so the panel's white body never peeks out.
 * Wrap the header in <View ref={peek.ref} onLayout={peek.onLayout}> and add peek.style to it.
 */
import { useRef as _useRef, useState as _useState, useCallback as _useCallback } from 'react';
export function usePeekFill() {
  const ref = _useRef<any>(null);
  const done = _useRef(false);
  const [minHeight, setMinHeight] = _useState<number | undefined>(undefined);
  const onLayout = _useCallback(() => {
    if (done.current) return;
    requestAnimationFrame(() => {
      ref.current?.measureInWindow((_x, y, _w, h) => {
        if (done.current || !h) return;
        done.current = true;
        const visible = Dimensions.get('window').height - y;
        if (visible > h + 1) setMinHeight(Math.ceil(visible));
      });
    });
  }, []);
  return { ref, onLayout, style: minHeight ? { minHeight } : null };
}
