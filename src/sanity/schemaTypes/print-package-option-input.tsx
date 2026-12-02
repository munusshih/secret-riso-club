"use client";
import { useEffect, useRef, useState } from "react";
import { set, unset, useFormValue, type NumberInputProps, type PreviewProps, type StringInputProps } from "sanity";
import type { PrintOption } from "../../lib/printing-service/model";

const inputStyle = { width: "100%", padding: 12, color: "inherit", background: "transparent", border: "1px solid #777", borderRadius: 4 };

export function PrintOptionInput(props: StringInputProps) {
  const root = useFormValue([]) as
    { quantities?: PrintOption[]; papers?: PrintOption[] } | undefined;
  const options = props.path.at(-1) === "quantityId" ? root?.quantities : root?.papers;
  return (
    <select {...props.elementProps} aria-label={props.schemaType.title}
      value={props.value || ""} disabled={props.readOnly}
      onChange={event => props.onChange(event.target.value ? set(event.target.value) : unset())}
      style={inputStyle}>
      <option value="">Choose an option</option>
      {options?.map(o => <option value={o.id} key={o._key}>{o.label}{o.available === false ? " (unavailable)" : ""}</option>)}
    </select>
  );
}

// Keep stored integer cents compatible with existing documents and Square orders.
export function DollarInput(props: NumberInputProps) {
  const [text, setText] = useState(props.value === undefined ? "" : (props.value / 100).toFixed(2));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(props.value === undefined ? "" : (props.value / 100).toFixed(2));
  }, [props.value]);
  return <input {...props.elementProps} type="number" inputMode="decimal" step="0.01" min="0"
    aria-label={props.schemaType.title} readOnly={props.readOnly} value={text} style={inputStyle}
    onFocus={event => { focused.current = true; props.elementProps.onFocus(event); }}
    onBlur={event => { focused.current = false; setText(props.value === undefined ? "" : (props.value / 100).toFixed(2)); props.elementProps.onBlur(event); }}
    onChange={event => {
      const next = event.target.value;
      setText(next);
      if (next === "") props.onChange(unset());
      else if (Number.isFinite(Number(next))) props.onChange(set(Math.round(Number(next) * 100)));
    }} />;
}

export function InkColorInput(props: StringInputProps) {
  return <input {...props.elementProps} type="color" aria-label={props.schemaType.title}
    value={/^#[0-9a-f]{6}$/i.test(props.value || "") ? props.value : "#000000"}
    disabled={props.readOnly} onChange={event => props.onChange(set(event.target.value))}
    style={{ width: 80, height: 44 }} />;
}

export function PrintPricePreview(props: PreviewProps & { quantityId?: string; paperId?: string }) {
  const root = useFormValue([]) as { quantities?: PrintOption[]; papers?: PrintOption[] } | undefined;
  const quantity = root?.quantities?.find(o => o.id === props.quantityId)?.label;
  const paper = root?.papers?.find(o => o.id === props.paperId)?.label;
  return props.renderDefault({ ...props, title: quantity && paper ? `${quantity} / ${paper}` : "Choose quantity and paper" });
}
