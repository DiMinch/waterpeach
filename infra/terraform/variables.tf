variable "aws_region" {
  description = "AWS region for the API stack. Prefer a region near Supabase and users."
  type        = string
  default     = "ap-southeast-1"
}

variable "environment" {
  type        = string
  description = "Deployment environment name."
  default     = "production"
}

variable "name_prefix" {
  type    = string
  default = "waterpeach"
}

variable "vpc_cidr" {
  type    = string
  default = "10.42.0.0/16"
}

variable "public_subnet_cidrs" {
  type    = list(string)
  default = ["10.42.0.0/20", "10.42.16.0/20"]
}

variable "private_subnet_cidrs" {
  type    = list(string)
  default = ["10.42.128.0/20", "10.42.144.0/20"]
}

variable "certificate_arn" {
  description = "ACM certificate ARN in the same region as the ALB, covering the API domain."
  type        = string
}

variable "api_domain_name" {
  description = "API hostname, e.g. api.example.com. Create its DNS record pointing to the ALB."
  type        = string
}

variable "vercel_origin" {
  description = "Exact production frontend origin, e.g. https://waterpeach.vercel.app."
  type        = string
}

variable "supabase_url" {
  type        = string
  description = "Supabase project URL."
}

variable "database_url_secret_arn" {
  type        = string
  description = "Secrets Manager ARN containing Supabase transaction-pooler DATABASE_URL."
}

variable "direct_url_secret_arn" {
  type        = string
  description = "Secrets Manager ARN containing the Supabase session/direct connection DIRECT_URL for migrations."
}

variable "supabase_service_role_key_secret_arn" {
  type        = string
  description = "Secrets Manager ARN containing SUPABASE_SERVICE_ROLE_KEY."
}

variable "gemini_api_key_secret_arn" {
  type        = string
  description = "Secrets Manager ARN containing GEMINI_API_KEY."
}

variable "b2b_api_key_secret_arn" {
  type        = string
  description = "Secrets Manager ARN containing a non-default B2B_API_KEY."
}

variable "auth_secret_secret_arn" {
  type        = string
  description = "Secrets Manager ARN containing the strong AUTH_SECRET required in cloud."
}

variable "redis_url_secret_arn" {
  description = "Optional Secrets Manager ARN containing REDIS_URL. Empty disables Redis."
  type        = string
  default     = ""
}

variable "task_cpu" {
  type    = number
  default = 512
}

variable "task_memory" {
  type    = number
  default = 1024
}

variable "desired_count" {
  description = "Keep at 1 when Redis is disabled; the API event bus is then process-local."
  type        = number
  default     = 1
}

variable "image_tag" {
  type        = string
  description = "Immutable image tag deployed by CI."
  default     = "bootstrap"
}

variable "enable_nat_gateway" {
  description = "Required to keep ECS tasks private while allowlisting a stable NAT EIP in Supabase. Adds hourly and data-processing charges."
  type        = bool
  default     = true
}
