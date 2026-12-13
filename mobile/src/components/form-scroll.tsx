import { createContext, useCallback, useEffect, useImperativeHandle, useMemo, useRef, type ComponentRef, type Ref } from "react";
import { ScrollView, type ScrollViewProps, type TextInput, type View } from "react-native";
import { fitsFormViewport, revealFieldOffset } from "./form-scroll-position";

type FieldView = ComponentRef<typeof View>;
type Editor = ComponentRef<typeof TextInput>;
type ScrollInstance = ComponentRef<typeof ScrollView>;
type FormFocus = { focus: (group: FieldView, input: Editor) => void; blur: (group: FieldView) => void };
export const FormFieldFocus = createContext<FormFocus | null>(null);

export function FormScrollView({ ref, children, ...props }: ScrollViewProps & { ref?: Ref<ScrollInstance> }) {
  const scroll = useRef<ScrollInstance>(null);
  const focused = useRef<{ group: FieldView; input: Editor } | null>(null);
  const frame = useRef<number | null>(null);
  const revision = useRef(0);
  useImperativeHandle(ref, () => scroll.current!, []);

  const reveal = useCallback(() => {
    const request = ++revision.current;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const field = focused.current;
      const view = scroll.current;
      const viewport = view?.getNativeScrollRef();
      const content = view?.getInnerViewRef();
      if (!field || !view || !viewport || !content) return;

      viewport.measureInWindow((_x, viewportTop, _width, viewportHeight) => {
        content.measureInWindow((_x, contentTop) => {
          const scrollToReveal = (fieldTop: number, fieldHeight: number) => {
            if (request !== revision.current || focused.current !== field || scroll.current !== view) return;
            const scrollY = viewportTop - contentTop;
            const target = revealFieldOffset(scrollY, viewportHeight, fieldTop - contentTop, fieldHeight);
            if (Math.abs(target - scrollY) >= 1) view.scrollTo({ y: target, animated: false });
          };

          field.group.measureInWindow((_x, fieldTop, _width, fieldHeight) => {
            if (fitsFormViewport(fieldHeight, viewportHeight)) scrollToReveal(fieldTop, fieldHeight);
            else field.input.measureInWindow((_x, inputTop, _width, inputHeight) => scrollToReveal(inputTop, inputHeight));
          });
        });
      });
    });
  }, []);

  const focus = useMemo<FormFocus>(() => ({
    focus(group, input) {
      focused.current = { group, input };
      reveal();
    },
    blur(group) {
      if (focused.current?.group === group) focused.current = null;
    },
  }), [reveal]);

  useEffect(() => () => {
    revision.current++;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  return <FormFieldFocus.Provider value={focus}>
    <ScrollView {...props} ref={scroll} keyboardShouldPersistTaps="handled" scrollsChildToFocus={false} removeClippedSubviews={false}
      onLayout={(event) => { props.onLayout?.(event); if (focused.current) reveal(); }}
      onContentSizeChange={(width, height) => { props.onContentSizeChange?.(width, height); if (focused.current) reveal(); }}>
      {children}
    </ScrollView>
  </FormFieldFocus.Provider>;
}
