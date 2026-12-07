// src/app/dashboard/profile/[id]/ViewAllReviewsDialog.tsx

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ProfileReview } from "@/modules/profile/types/profile";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.15 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

function ReviewCard({
  review,
  renderStars,
}: {
  review: ProfileReview;
  renderStars: (rating: number) => React.ReactNode;
}) {
  return (
    <motion.div
      variants={cardVariants}
      className="border-b pb-4 last:border-b-0"
    >
      <div className="flex items-start space-x-4">
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-black dark:text-white">
              {review.reviewerName}
            </p>
            <div className="flex">{renderStars(review.rating)}</div>
          </div>
          <p className="text-sm text-[#C4C4C4] mt-1">
            {new Date(review.createdAt).toLocaleDateString()}
          </p>
          <p className="text-sm sm:text-base text-black dark:text-white mt-2">
            {review.feedback}
          </p>
        </div>
      </div>
    </motion.div>
  );
}

interface ViewAllReviewsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reviews: ProfileReview[];
  renderStars: (
    rating: number,
    interactive?: boolean,
    onSelect?: (val: number) => void
  ) => React.ReactNode;
}

export default function ViewAllReviewsDialog({
  open,
  onOpenChange,
  reviews,
  renderStars,
}: ViewAllReviewsDialogProps) {
  const [page, setPage] = React.useState(1);
  const itemsPerPage = 5;
  const totalPages = Math.ceil(reviews.length / itemsPerPage);
  
  const currentReviews = React.useMemo(() => {
    const startIndex = (page - 1) * itemsPerPage;
    return reviews.slice(startIndex, startIndex + itemsPerPage);
  }, [reviews, page]);

  React.useEffect(() => {
    if (open) setPage(1);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>All Reviews ({reviews.length})</DialogTitle>
        </DialogHeader>
        <AnimatePresence>
          {open && (
            <motion.div
              className="space-y-6 mt-4"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
            >
              {currentReviews.map((review) => (
                <ReviewCard
                  key={review.id}
                  review={review}
                  renderStars={renderStars}
                />
              ))}

              {totalPages > 1 && (
                <div className="flex justify-between items-center pt-4 border-t">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="px-4 py-2 text-sm disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <span className="text-sm">Page {page} of {totalPages}</span>
                  <button
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="px-4 py-2 text-sm disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}