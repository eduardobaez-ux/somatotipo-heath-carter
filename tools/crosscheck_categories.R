# Independent cross-check (base R) of the 13-category classification and chi-square test.
# Usage: Rscript tools/crosscheck_categories.R tests/fixtures/synthetic_three_groups.csv > tests/fixtures/r_categories.json
# Classification re-implemented here from Carter (2002, p. 10) definitions, on components rounded to 0.1.
# SPDX-License-Identifier: MIT
args <- commandArgs(trailingOnly = TRUE)
d <- read.csv(args[1], fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE)
x <- (d$triceps_mm + d$subscapular_mm + d$supraspinale_mm) * 170.18 / d$height_cm
en <- -0.7182 + 0.1451 * x - 0.00068 * x^2 + 0.0000014 * x^3
me <- 0.858 * d$humerus_breadth_cm + 0.601 * d$femur_breadth_cm + 0.188 * (d$arm_girth_flexed_cm - d$triceps_mm / 10) +
  0.161 * (d$calf_girth_cm - d$calf_skinfold_mm / 10) - 0.131 * d$height_cm + 4.5
hwr <- d$height_cm / d$mass_kg^(1/3)
ec <- ifelse(hwr >= 40.75, 0.732 * hwr - 28.58, ifelse(hwr > 38.25, 0.463 * hwr - 17.63, 0.1))
en[en <= 0] <- 0.1; me[me <= 0] <- 0.1; ec[ec <= 0] <- 0.1
r10 <- function(v) round(v * 10 + sign(v) * 1e-9)   # integer tenths
cat13 <- function(e, m, c) {
  E <- r10(e); M <- r10(m); C <- r10(c)
  if (abs(E - M) <= 10 && abs(M - C) <= 10 && abs(E - C) <= 10) return("central")
  v <- c(endo = E, meso = M, ecto = C); o <- order(-v, c(1, 2, 3)); a <- names(v)[o[1]]; b <- names(v)[o[2]]; z <- names(v)[o[3]]
  nm <- c(endo = "endomorph", meso = "mesomorph", ecto = "ectomorph"); adj <- c(endo = "endomorphic", meso = "mesomorphic", ecto = "ectomorphic")
  if (v[a] - v[b] <= 5) { p <- sort(c(a, b)); key <- paste(p, collapse = ",")
    return(switch(key, "endo,meso" = "mesomorph_endomorph", "ecto,meso" = "mesomorph_ectomorph", "ecto,endo" = "endomorph_ectomorph")) }
  if (v[b] - v[z] <= 5) return(paste0("balanced_", nm[a]))
  paste0(adj[b], "_", nm[a])
}
k <- mapply(cat13, en, me, ec)
tab <- table(factor(k), factor(d$group))
tab <- tab[rowSums(tab) > 0, , drop = FALSE]
ct <- suppressWarnings(chisq.test(tab, correct = FALSE))
set.seed(20261126); mc <- suppressWarnings(chisq.test(tab, simulate.p.value = TRUE, B = 100000))
V <- sqrt(unname(ct$statistic) / (sum(tab) * (min(dim(tab)) - 1)))
num <- function(v) formatC(v, digits = 15, format = "g")
cat("{\n")
cat(sprintf('"categories": [%s],\n', paste0('"', rownames(tab), '"', collapse = ",")))
cat(sprintf('"groups": [%s],\n', paste0('"', colnames(tab), '"', collapse = ",")))
cat(sprintf('"counts": [%s],\n', paste(apply(tab, 1, function(r) sprintf("[%s]", paste(r, collapse = ","))), collapse = ",")))
cat(sprintf('"x2": %s, "df": %d, "p": %s, "cramer_v": %s,\n', num(unname(ct$statistic)), unname(ct$parameter), num(ct$p.value), num(V)))
cat(sprintf('"mc_p_B100000": %s,\n', num(mc$p.value)))
cat(sprintf('"R_version": "%s"\n}\n', R.version.string))
