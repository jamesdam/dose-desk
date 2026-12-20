import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';
import { Slot } from '@radix-ui/react-slot';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground [a&]:hover:bg-primary/90',
        secondary: 'bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90',
        destructive:
          'bg-destructive text-white focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90',
        outline: 'border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        ghost: '[a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 [a&]:hover:underline',
        // DESIGN.md status tokens: colour, border style and the label's icon and word together, never colour alone.
        counts: 'border-current bg-counts-tint text-counts',
        complete: 'border-current bg-counts-tint text-counts',
        settled: 'border-current bg-counts-tint text-counts',
        does_not_count: 'border-current bg-does-not-count-tint text-does-not-count',
        needs_review: 'border-2 border-current bg-needs-review-tint text-needs-review',
        unsupported: 'border-dashed border-current bg-unsupported-tint text-unsupported',
        escalated: 'border-[3px] border-double border-current bg-unsupported-tint text-unsupported',
        extraneous: 'border-current bg-extraneous-tint text-extraneous',
        due: 'border-current bg-due-tint text-due',
        undecided: 'border-dotted border-current bg-undecided-tint text-undecided',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function Badge({
  className,
  variant = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'span';

  return <Comp data-slot="badge" data-variant={variant} className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
