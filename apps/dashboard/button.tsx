import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { twMerge } from "tailwind-merge";

const variants = cva(
	"inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition disabled:opacity-50",
	{
		variants: { variant: { default: "primary", outline: "outlined" } },
		defaultVariants: { variant: "default" },
	},
);
export function Button({
	className,
	asChild,
	variant,
	...props
}: ComponentProps<"button"> & {
	asChild?: boolean;
	variant?: "outline" | "default";
}) {
	const Comp = asChild ? Slot : "button";
	return (
		<Comp className={twMerge(variants({ variant }), className)} {...props} />
	);
}
