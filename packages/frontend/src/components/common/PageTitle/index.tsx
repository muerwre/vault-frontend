import Head from 'next/head';

interface PageTitleProps {
  title: string;
}

const PageTitle = ({ title }: PageTitleProps) => (
  <Head>
    <title>{title}</title>
  </Head>
);

export { PageTitle };
