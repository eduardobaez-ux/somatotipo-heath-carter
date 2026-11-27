# Independent cross-check (base R only) of the somatotype engine and group comparisons.
# Usage: Rscript tools/crosscheck.R tests/fixtures/synthetic_three_groups.csv > tests/fixtures/r_reference.json
# SPDX-License-Identifier: MIT
args <- commandArgs(trailingOnly = TRUE)
d <- read.csv(args[1], fileEncoding = "UTF-8-BOM", stringsAsFactors = FALSE)
x <- (d$triceps_mm + d$subscapular_mm + d$supraspinale_mm) * 170.18 / d$height_cm
endo <- -0.7182 + 0.1451 * x - 0.00068 * x^2 + 0.0000014 * x^3
meso <- 0.858 * d$humerus_breadth_cm + 0.601 * d$femur_breadth_cm +
  0.188 * (d$arm_girth_flexed_cm - d$triceps_mm / 10) + 0.161 * (d$calf_girth_cm - d$calf_skinfold_mm / 10) -
  0.131 * d$height_cm + 4.5
hwr <- d$height_cm / d$mass_kg^(1/3)
ecto <- ifelse(hwr >= 40.75, 0.732 * hwr - 28.58, ifelse(hwr > 38.25, 0.463 * hwr - 17.63, 0.1))
endo[endo <= 0] <- 0.1; meso[meso <= 0] <- 0.1; ecto[ecto <= 0] <- 0.1
S <- cbind(endo, meso, ecto); g <- factor(d$group); N <- nrow(S); k <- nlevels(g)
gm <- colMeans(S)
means <- t(sapply(levels(g), function(l) colMeans(S[g == l, , drop = FALSE])))
ssb <- sum(sapply(levels(g), function(l) sum(g == l) * sum((means[l, ] - gm)^2)))
ssw <- sum(sapply(seq_len(N), function(i) sum((S[i, ] - means[as.character(g[i]), ])^2)))
F <- (ssb / (k - 1)) / (ssw / (N - k)); p <- pf(F, k - 1, N - k, lower.tail = FALSE)
sam <- sapply(levels(g), function(l) { s <- S[g == l, , drop = FALSE]; mean(sqrt(rowSums(sweep(s, 2, means[l, ])^2))) })
sav <- sapply(levels(g), function(l) { s <- S[g == l, , drop = FALSE]; mean(rowSums(sweep(s, 2, means[l, ])^2)) })
an <- lapply(list(endo = endo, meso = meso, ecto = ecto, hwr = hwr), function(v) { a <- summary(aov(v ~ g))[[1]]; c(F = a$`F value`[1], p = a$`Pr(>F)`[1]) })
num <- function(v) formatC(v, digits = 15, format = "g")
cat("{\n")
cat(sprintf('"first_rows": [%s],\n', paste(sprintf("[%s,%s,%s]", num(endo[1:5]), num(meso[1:5]), num(ecto[1:5])), collapse = ",")))
cat(sprintf('"groups": [%s],\n', paste0('"', levels(g), '"', collapse = ",")))
cat(sprintf('"means": [%s],\n', paste(apply(means, 1, function(r) sprintf("[%s]", paste(num(r), collapse = ","))), collapse = ",")))
cat(sprintf('"sam": [%s], "sav": [%s],\n', paste(num(sam), collapse = ","), paste(num(sav), collapse = ",")))
cat(sprintf('"sanova": {"ssb": %s, "ssw": %s, "df1": %d, "df2": %d, "F": %s, "p": %s},\n', num(ssb), num(ssw), k - 1, N - k, num(F), num(p)))
cat(sprintf('"anova": {%s},\n', paste(sprintf('"%s": {"F": %s, "p": %s}', names(an), sapply(an, function(a) num(a["F"])), sapply(an, function(a) num(a["p"]))), collapse = ", ")))
cat(sprintf('"R_version": "%s"\n}\n', R.version.string))
