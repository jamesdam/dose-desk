import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';
import { Slot } from '@radix-ui/react-slot';

const STATUS = 'rounded-md px-1.5 font-medium ring-1 ring-inset';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3',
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
        // DESIGN.md status tokens: a soft tint, a faint inset ring and the label's drawn icon and word, never colour alone.
        counts: cn(STATUS, 'bg-counts-tint text-counts ring-counts/20'),
        complete: cn(STATUS, 'bg-counts-tint text-counts ring-counts/20'),
        settled: cn(STATUS, 'bg-counts-tint text-counts ring-counts/20'),
        does_not_count: cn(STATUS, 'bg-does-not-count-tint text-does-not-count ring-does-not-count/20'),
        needs_review: cn(STATUS, 'bg-needs-review-tint text-needs-review ring-needs-review/25'),
        unsupported: cn(STATUS, 'bg-unsupported-tint text-unsupported ring-unsupported/20'),
        escalated: cn(STATUS, 'bg-escalated-tint text-escalated ring-escalated/20'),
        extraneous: cn(STATUS, 'bg-extraneous-tint text-extraneous ring-extraneous/25'),
        due: cn(STATUS, 'bg-due-tint text-due ring-due/20'),
        undecided: cn(STATUS, 'bg-undecided-tint text-undecided ring-undecided/25'),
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
